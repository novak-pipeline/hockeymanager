# Highlights in the Feed

Owner item (agent queue): "Highlights in the Feed: league goals and big moments, junior prospects' clips before
the draft, weekly Top 5; social clip export only if the 3D passes the jank rubric." Built 2026-12-20 on branch
`worktree-agent-a61f7f12538d84331`. Code: `src/engine/highlights/` (one header comment per file), the career
hooks in `career.ts` (`highlightsDay`, `getHighlightClip`, `logProspectGoals`, `postProspectClip`), the player
`src/renderer/components/playback/HighlightPlayer.tsx`, the Feed tile in `FeedScreen.tsx`, the Tape button on
`DraftRankingsScreen.tsx`. Photo walk: `scripts/dev/highlights-snap.mjs`.

## How a clip of a game nobody watched is made

Only the user's watched games are played by the agent engine (a picture, 4 Hz frames). Every other league game is
quick-simmed: its stream is a game sheet (who scored, when, at what strength, from whom) with no positions. Three
ways to get a picture were weighed:

1. Play every league game with the agent engine: about 2 s a game in node. A league night is 8-16 games, so
   20-30 s a day. Rejected.
2. Draw a fake play from the sheet (an animation of "a goal"). Fast, but the men and the play would be invented.
3. **Re-enactment on demand (chosen).** When a clip is opened, the agent engine plays short stretches (90 s) of the
   right period with the night's stored lineups, the sheet's unit in every slot, the beaten goalie a little leaky
   and the finish dice doubled, until the credited scorer scores at the sheet's strength for the right side
   (power-play goals start with a man in the box; 3-on-3 overtime uses the sheet's trio). A save moment plays the
   period until that goalie makes a high-danger save. The search is seeded from the moment id, so the same save
   gives the same clip. The clip is labelled "Re-created from the game sheet: the men and the moment are right,
   the play is the engine's."

The day loop pays only for reading each box score and storing the lineups; nothing is simulated until a clip is
opened. A watched game's moments are cut from its own stream (real tape, labelled "From the game you watched").

Measured (generated league, 40 days): 14 clips asked for, 10 found, mean 1.7 s. Forwards 9 of 9 (0-2.9 s).
Defencemen are the weak spot: the agent engine's D shoot about 1 shot in 20, so 4 of 5 D goals missed at 60
tries even with their finish ×8 (`RE_SCORING_D`). 120 tries found 1 more at up to 6 s; 160 found 2 more at up to
8 s. Kept at 60 tries (about 3 s at worst); a miss is remembered and the player says there is no tape rather than
show another man scoring. Mod database, spring: 7 of 8 prospect clips found, 0.1-1.8 s.

## What posts, and the score

`moments.ts` scores each moment from a table: base by kind (career milestone 84, fiftieth 82, hat trick 70,
overtime winner 66, first NHL goal 66, late winner 60, late tying goal 56, fight 56, shorthanded 52, late save 52,
big hit 48, shutout save 46), plus 10 in the playoffs, 12 for the user's club (6 against it), 6 for a goal late
in a one-goal game. A day posts the league's best moment at 64 or more, plus the user's club's best at 56 or more
when that is a different moment: one or two a day (44 posts in 40 days on the generated league). Highlights sit
at salience 70 or less, under the inbox bar. Hits and fights only come from watched games (the quick sim has no
honest picture of them); empty-net goals are never picked.

Weekly Top 5: every seven days, the five best moments since the last one, no game, player or (more than twice)
kind repeated, counted down 5 to 1.

The draft class on tape (`prospects.ts`): from the mid-season board on, a goal by one of the public board's top
32 in his own league is kept with that night's lineups. From 60% of the regular season through the playoffs, one
prospect post every 3 days, best-ranked first, each kid once, 8 a spring. Needs a world with junior leagues (the
multi-league mod database); a generated league has none.

## Timing

Sim-day time, generated league seed 2029, first 40 regular-season days (scratch harness, node):

| | mean | median | p90 |
|---|---|---|---|
| before (597db785) | 37.3 ms | 34.0 | 53.5 |
| after, run 1 | 34.9 | 32.4 | 51.9 |
| after, run 2 | 36.3 | 31.8 | 54.3 |

No measurable change (run-to-run noise is larger). Mod database, a whole regular season (184 days, mean day
180-190 ms): the highlights hooks cost 3.0 ms a day on average (moments 0.5, prospect goals 0.2, the weekly board
read 2.3, posting 0.03), about 1.7%. The board read was 6.1 ms a day through `getDraftRankings`; it now orders the
board directly (`buildDraftBoard` + `analystRank`, the same order).

Save size: the desk keeps at most 160 moments, 90 games' lineups, 14 real tapes, 80 prospect moments and 60
prospect games: about 135 KB of JSON at the caps (saves are gzip).

## Social clip export: not built

The owner's condition: only if the 3D passes `docs/3D-JANK-RUBRIC.md`. Measured 2026-12-20 on this branch
(owner models, harness at default settings):

- **Jank meter**, seed 5, 6 × 40 s: score **21.2** spikes per skater-minute (hands, feet, head); extras 16.9.
  Steady-skating foot roughness 33.6% of frames over 25 m/s². Skate skid over 3 ft/s 11.5%, a skate sliding
  while the body stands still 19.1%, hand off the shaft 0.14%. Worst switches: `mode arriving>play` 10.6 cm mean
  pop (max 18.9) with a spike in 73% of them; `grip carry>relaxed` max 57.7 cm; `mirror` 11.6 cm mean, a spike
  every time; `+check_boards` 49 cm; a ragdoll start 58 cm.
- **Clip-through**, seed 5, 40 s: forearm through torso 3.51% of skater-frames (12.2% while receiving a pass,
  17% in a hockey stop while receiving), stick through thigh 0.05%, forearm through thigh 0.01%. (The handoff notes
  the meter's oval trunk over-counts forearm-through-torso in `hold_two`.)
- **Contact sheet**, seed 5, 21 frames at the default broadcast camera across the game: frame v-10 shows two
  skaters overlapping at the boards (rubric line 9, clipping); frame v-16 a carrier with both hands up by the
  shoulder (line 12 borderline).

The rubric fails on any frame showing a line, and line 8 (snap) and line 9 (clipping) are still on the meters.
**Verdict: the 3D does not pass; no export was built.** The 3D still plays highlights when the match view is set
to 3D (2D is the default for highlights). My Replays already has a "Save as video" for the user's own saved
replays (MediaRecorder on the 3D canvas); a Feed export would reuse it once the rubric passes.

## Left

- Defencemen's goals: about half find no re-enactment. A fix belongs in the engine (an opt-in point-shot bias
  for re-enactment), not in more tries.
- The re-enactment cache lives in memory (24 clips); after a reload a clip is searched again (same result).
- Prospect posts need the multi-league world; the generated league shows none.
- German: the player chrome is translated; the captions are engine prose, English only, like the rest of the Feed.
- Export: when the rubric passes, add "Save as video" to the highlight player using the My Replays recorder.
