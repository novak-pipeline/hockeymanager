# Shots, second shots, entries, hits and the last minute against the NHL

Measured 2026-12-24 with `src/engine/audit/realism.measure.test.ts` (its header has the commands). Watched engine: 320 games,
160 on fictional league 99 and 160 on the imported league, seeds 810000+, the same games before and after. +/- is 95%.

## The real figures

- **Play by play, 64 games of 2023-24** (NHL API, aggregates only). Per team-game: missed 13.8, blocked 17.4, shots on goal
  29.6 with goals, attempts about 61, hits 22.5, faceoffs 54.9 a game, icings 7.8 a game, about 17 goalie freezes a game. Second
  attempts by the same side within 3 s of a save: 3.0. Last minute of the third: 21 goals, 3.7 times an ordinary minute; on 21
  goals that is roughly +/- 1.6. Goalie pulled 97 s from the end when a goal down (25 games), 196 s two down (13), 173 s three
  down (4). Net empty 56 s a game; the leaders try it 0.73 times a game.
- **Season totals** 2022-23 to 2024-25: 3.0-3.1 goals and 28-31 shots a team-game, save % .900-.904, about 0.33-0.40 empty-net
  goals a game.
- **Zone entries** are not in the NHL's data. Hand counts, five on five only: Flyers, one season, 4,856 for and 4,765 against
  (broadstreethockey.com; about 74 per 60 minutes of five on five); Jets, 20 games, 1,256 and 1,302 (jetsnation.ca; about 80); Leafs
  2015-16, 59.1 per 60 (theleafsnation.com). So 60 to 80.

## Before and after, watched engine

| per team-game unless said | NHL | before | after |
|---|---|---|---|
| missed shots | 13.8 | 19.4 +/-0.3 | **15.0 +/-0.3** |
| second attempts within 3 s of a save | 3.0 | 5.2 +/-0.2 | **2.7 +/-0.2** |
| attempts | 61 | 72.1 +/-0.7 | 67.8 +/-0.6 |
| blocked shots | 17.4 | 20.4 +/-0.4 | 20.6 +/-0.3 |
| zone entries per 60, all | - | 91.4 +/-0.6 | 91.4 +/-0.7 |
| ... clears from his own end apart | 60-80 | about 71 | 71.3 +/-0.6 |
| hits | 22.5 | 27.2 +/-0.5 | 27.4 +/-0.4 |
| last minute, x an ordinary minute | 3.7 (+/-1.6) | 3.7 +/-0.6 | 3.1 +/-0.7 |
| seconds left at the pull (all deficits) | about 135 | 68 +/-4 | 140 +/-6 |
| net empty, s a game | 56 | 36 +/-5 | 72 +/-7 |
| tries at the empty net a game | 0.73 | 0.94 +/-0.14 | 0.70 +/-0.12 |
| empty-net goals a game | 0.33-0.40 | 0.34 +/-0.06 | 0.38 +/-0.06 |
| goals by the side with six a game | - | 0.08 +/-0.03 | 0.13 +/-0.04 |
| goals | 3.0-3.1 | 3.04 +/-0.12 | 2.99 +/-0.16 |
| shots on goal | 28-31 | 32.2 +/-0.5 | 32.3 +/-0.6 |
| save % | .900-.904 | .911 +/-.003 | .913 +/-.005 |
| power play % | about 20-21 | 19.1 +/-1.2 | 18.5 +/-1.4 |
| home win % | - | 50.6 +/-7 | 51.6 +/-5 |
| faceoffs a game | 54.9 | 58.3 +/-0.8 | 56.5 +/-0.8 |
| icings a game | 7.8 | 7.4 | 7.4 |
| goalie freezes a game | 17 | 22.2 +/-0.4 | 20.5 +/-0.6 |
| penalties | 3.7 | 3.73 | 3.77 |
| top line, minutes | about 20 | 20.7 | 20.6 |
| good slot looks a game: shot / passed back | - | 82.0: 71.6% / 4.7% | 77.8: 70.6% / 5.4% |

"Before" for the clears row is a 10-game count. 

Quick sim (the background games), 4,000 games on each league, fictional / imported: last minute 2.18x -> 3.36x / 2.13x -> 3.10x; empty-net
goals a game 0.13 -> 0.40 / 0.11 -> 0.38; goals a team-game 3.07 -> 3.14 / 3.25 -> 3.32; save % .904 -> .907 / .902 -> .905; shots, hits
(22.8), penalties, home wins and ice time unchanged. `BASE_SHOT_CONVERSION` went 0.0825 -> 0.079 to make room for the empty-net
goals. The 2.08x in the queue was this sim; the watched engine was already near 3.7x.

## What changed in the play

- `SECOND_SHOTS` (agentSim.ts): pads steer the puck to the corner; the goalie smothers it when somebody is there to jam at it and
  plays it on when nobody is; a defender on a man's hip ties up his stick after a save or a block; a block comes off the shins at
  an angle, not straight back to the shooter.
- `AGENT_TUNING.missBase` 0.34 -> 0.29: a third of unblocked attempts miss, as in the NHL. `finishK` 0.72 -> 0.75 for the
  rebound goals that went.
- `GOALIE_PULL` (shared/goaliePull.ts, both engines): the goalie goes earlier, and earlier still two or three down.
- `EN_SENSE` (brain.ts): the leaders only try the empty net when they like the shot; in the last minute they let it go.
- `TURN` (physics.ts) and `FACE_PLAY.spin` (brain.ts): see docs/handoff/shot-realism.md.
- Quick sim: the last minutes are played through second by second, reading the score as it changes.

## Not closed

- Attempts and blocks: mostly closed, see the next section.
- Hits are 5 over. Not touched: the real figure swings a lot by rink scorer, and fewer hits would be seen.
- Entries needed no change: about 20 of the 91 are clears and icings from a team's own end, which a tracker does not count.

## Shut lanes, the open point man, blind passes (2026-12-24, second round)

Same base either way (dfcfa1ca + the VT12 fix), the new rules off and on. Before 160 games, after 320; seeds 810000+, half import.

| per team-game | NHL | before | after |
|---|---|---|---|
| attempts | 61 | 71.1 +/-0.9 | **66.0 +/-0.5** |
| blocked shots | 17.4 | 21.7 +/-0.5 | **18.5 +/-0.4** |
| shots on goal | 28-31 | 33.7 +/-0.6 | 32.1 +/-0.4 |
| hits | 22.5 | 27.1 +/-0.6 | 26.6 +/-0.4 |
| goals | 3.0-3.1 | 3.19 +/-0.15 | 2.81 +/-0.12 |
| good slot looks shot / passed back | - | 76.6 / 4.0% | 77.3 / 3.9% |

Goals on the 160 games both runs share: 0.28 +/-0.26 fewer. Scoring is being set on the goalie side, so nothing was tuned here for it.

Watched things, a game (24 games, fictional league, `oddPlay.measure.test.ts`):

| | before | after |
|---|---|---|
| blind passes that are no real drop pass | 6.8 | **0.0** |
| real drop passes | 3.5 | 3.7 |
| pressed man, open point man (0.24 s or more): found | 17% of 116 | **26% of 85** |
| ... puck lost instead | 25%, 29 a game | 24%, **20 a game** |
| ... found by the worst / middle / best third in vision and composure | 16 / 16 / 18% | 24 / 25 / 29% |
| skated hard for 4 s and ended where he began | 1.8 | 1.1 (few: noise) |

- **Attempts** (`ZONE_PLAY.holdLane`, brain.ts): about 17 attempts a team-game went into a lane that had shut while he loaded the shot. From
  beyond 36 ft a man who keeps his head (composure) now pulls it down. Applied inside the slot as well it gave attempts 55-63 but
  good looks shot fell to 58-70%, so the slot is left out.
- **Point man** (`POINT_OUT`): low and pressed, he looks for him once a touch; vision and composure decide if he sees him. Not from the slot.
- **Blind passes** (`DROP_PASS`): any pass back under 20 ft counted as a drop and skipped the turn. A drop is now a man skating up ice
  leaving it for a mate coming on behind him. The old count of 14 a game also read his facing up to a quarter second early.
- **Left:** a point man open for a full second is still found only 19% of the time. Attempts are 5 over, hits 4.
