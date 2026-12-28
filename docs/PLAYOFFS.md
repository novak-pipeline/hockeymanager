# The Playoffs

Owner, 2026-12-14: "playoffs in general is something we haven't touched much, overhaul that aspect of the game."
The bar is EXCELLENCE.md **B3.3**: playoffs feel twice as loud as the regular season, with stakes framing,
elimination-game dread, the handshake line and a proper Cup moment. This note records the audit, what was built,
the calibration against real NHL springs, and what is left.

## 1. The audit (before)

Method: `src/engine/career/playoffAudit.harness.test.ts` plays careers on the autopilot through two springs on the
imported 32-team league (a contender, Colorado, and the weakest roster, Vancouver) and dumps every inbox item the GM
sees while the playoffs run, the bracket view, and repeated sentence skeletons. Engine numbers come from
`src/engine/league/playoffCalibration.harness.test.ts`. Reports were written outside the repo.

What was flat, wrong, missing or repetitive:

**Wrong (truthfulness)**
- Playoff result mails used regular-season copy: "take two points they were outplayed for", "take one point from the
  Minnesota Wild" after an overtime loss, "Three-on-three, and it did not last long" and "a defenceman pinching on a
  three-on-three" about 5-on-5 playoff overtime.
- The series-won/eliminated mail was dated the day before the clinching game's result, so it arrived first.
- The bracket printed wrong seeds on the 16-team field: the view assumed four clubs per conference, so a 1-v-8 read 1-v-4.
- "A rivalry is born: WSH vs COL" and "COL vs WSH: a heated rivalry ignites" both fired inside the same series, and
  similar pairs fired for every series in the bracket.

**Flat**
- No series preview. "Playoffs begin — you are in!" said "Best-of-7 series, win 4 to advance" and did not name the opponent.
- Result mails had no series context: "Apr 20: Win 7-1 vs STL". No 2-0, no elimination game, no Game 7.
- The Cup: "YOUR Colorado Avalanche are the champions. The city is on fire (the good kind)."
- League series ended as score lines in a nightly digest; two Game 7s on one night read "Minnesota and Carolina go through".

**Repetitive**
- The handshake line and the beards mail were one fixed sentence each: verbatim three times a spring and every year.

**Missing**
- No decisions between games: the GM could not be asked about his goalie, a hurt player or the matchup.
- Playoff hockey in the quick sim (which plays every game the GM does not watch) scored 0.82 of the regular season on
  the real league, below the NHL's 0.90-0.97; hits per game were the same as in the regular season.
- Favourites were too safe: a 10+ place standings gap was an upset 6.5% of the time (NHL about 25%).
- A missed spring got one line: "The draft order smiles on the fallen." No lottery odds, no word from the board.
- Distractions: about fifteen junior and European title mails, U18 rosters and scouting digests while the GM's own
  series was on.
- Nothing remembered: a 3-1 collapse or a Game 7 overtime winner left no trace the next spring.

## 2. What changed

### Series as stories (`src/engine/story/seriesStory.ts`)
- **Series state**: score, stakes of the next game (opener, normal, a chance to close, elimination, Game 7), who is
  facing elimination, 3-1 comebacks in progress and completed. Bracket label ("Colorado lead 3-1") and stakes label
  ("Game 5 · Colorado can close it out", "Game 7").
- **Storylines that are receipts**, from per-series player lines the career tallies for every game: a hot goalie
  (three starts, .935+), a club's regular-season scoring leader held pointless through three games, the hitter (four a
  game, twelve at least), overtime winners (double and triple overtime named), a run of three after trailing, home ice
  holding, the series' top scorer.
- **The preview** before Game 1 of each of our series: home ice, the season series, the goalie duel with save
  percentages, each club's leading scorer, who is missing, the last playoff meeting or our memory of it, fights this
  season, the columnist's pick (Sam Carver) and the model's percentage (PuckModel).
- **Every result** of ours: headline "Game 3: … · Lead 2-1", body adds where the series stands, the top storyline, and
  what the next game means ("Lose Game 6 and the season is over", "Game 7 is at home").
- **A series ends**: comeback, Game 7 in overtime, Game 7, sweep, upset and ordinary write-ups, plus a handshake line
  from a ledgered pool. League series decided on a night we play get an "Elsewhere" mail; on other nights the decided
  series leads the nightly digest.
- **Truth fixes**: `playoffSafePool` drops regular-season talk (points, standings, three-on-three, shootout) from the
  result, story and player-night pools in a playoff game, with playoff siblings at the same conditions so the pools'
  specificity is unchanged. Coach quotes skip the same lines. Series-end mail is dated with its clinching game.

### GM decisions (`maybeConvenePlayoffMeeting`, `playoffRoom.ts`)
Rebuilt 2026-12-22 as an argument between the staff; the full description is in MEETINGS-DESIGN.md, "The playoff staff
meeting, as built". In short: at most two a series (before Game 1, and once when it turns), one or two questions, each
pulling a lever the sim already had (net, a hurt man, matchup, a line, pair, power-play or lineup spot). The answer
holds for the series, and the series says who was right.
Continue routes the GM into it through the existing `staffMeetingDue` beat gate, and the Playoffs screen has a button
for it. Simmed past or delegated, a hurt man stays out and the head coach's side wins the rest.

### Playoff hockey in the sim (`src/engine/league/playoffFeel.ts`, quick sim playoff branch only)
- **Hot goalies**: every goalie carries a spring-long run factor on his night (mean 1.0, sd 6%), so some springs a
  netminder finds it and steals a round. Mean 1, so league scoring is unchanged.
- **Tighter, but not too tight**: the quick sim's own playoff scoring multiplier is 0.96 (the shared 0.88 stays for the
  full sim, whose test bound it is tuned to).
- **More physical, fewer whistles**: hits ×1.15 on the box score, minor penalties ×0.9.
- **Louder buildings**: home-ice edge 0.06 in the playoffs (0.045 in the regular season).
- **Watched game**: the same goalie run factor through the shared game shell, and a playoff edge on intensity (+0.10, +0.04 a round, +0.10 in an elimination game, +0.05 Game 7,
  capped 0.35) through the existing `intensity` input, which the watched engine reads as hit appetite and a shorter fuse.
- **Wear over a run** (career): each man who dressed sheds 4 fatigue on every day off, in a series or
  between two: wear still builds through a long series, and the break between rounds takes most of it off. Injuries
  run on the calendar: every day between two nights comes off them (section 7).
- Regular season: untouched. Every change is behind `rules === 'playoff'` or an option the regular season never passes.

### Presentation
- **Playoffs screen**: your series front and centre (big score, stakes chip, a G1-G7 strip, storylines, leaders, and a
  "Your staff want a word" button when the meeting is waiting); the bracket's cards open any series' story below; empty
  rounds say what they wait on; "Springs the club remembers". Seeds fixed.
- **The bracket (2026-12-20, owner ask: "more like a bracket showing east and west leading to the middle")**: one
  screen, no page scroll at 1366x768 and 1920x1080. The conference whose name says East on the left, the other on the
  right, rounds stepping inward, the Final in the middle with the champion over it; connector lines measured off the
  boxes (violet where your club came through). Each box: crests, seeds, abbreviations (club names when the box is wide
  enough), wins, the leader's wins in amber, the beaten club dimmed, your club with the standings' violet bar. Rounds not
  yet drawn show the clubs already through and TBD. Your live series is one strip above (score, stakes, Open the series,
  the meeting button); out of it, the skip strip. A series opens in a dialog: every game (score, OT/2OT, the
  game-winner's scorer), storylines and leaders. In the regular season the screen draws the bracket today's standings
  would seed ("If the season ended today", `Career.getProjectedPlayoffs`, Competitions > Playoffs). A format the
  two-sided bracket cannot draw (one conference, rounds that do not halve) falls back to plain round columns.
- **Playoff stats** (`PlayoffStatsScreen.tsx`, `src/engine/league/playoffStats.ts`): skaters GP, G, A, P, +/-, PIM,
  PPG, SHG, GWG, OTG, SOG, ATOI; goalies GP, W, L, SV%, GAA, SO, SV, SA. Sortable, position and My club filters,
  your players on the violet bar as in Competitions > Statistics. A tab beside the bracket in the spring and in the
  summer; the palette has it too. The book keeps the live spring and the ten before it (`CareerSnapshot.playoffStatBook`,
  optional); a save from before it starts the spring from the Conn Smythe lines (games, goals, assists, saves), so a
  spring under way at the update shows zeros for the other columns. Goalie decisions follow the regular-season rule
  (most ice time on each side), GWG is the winner's goal one past the loser's total, OTG the GWG of an overtime game.
- **Dashboard**: the next-game panel is titled "First Round · Game 5" and leads with the series line, stakes and storyline.
- **Inbox**: junior and European title mail with none of our players goes to the Feed while our run is alive.
- **Broadcast**: a pregame story card for every playoff game we watch ("GAME 7", "First Round · Tied 3-3"), through
  the existing storyline cards (2D and 3D directors); no render3d code changed.

### The run's memory
- Memories (comeback, collapse, Game 7 in or out of overtime, sweep either way, Cup, Final loss) are written when our
  series ends and kept in the save (40 most recent).
- They come back: in the next spring's "Playoffs begin" mail ("Last spring ended with a 3-1 series lead against
  Dallas that did not hold."), in the preview against the same club, in the dashboard's pre-game storyline in the
  regular season (within three springs), and listed on the Playoffs screen.
- **The Cup**: the mail names the captain, who he handed it to next, the players who dressed and the GM's own name on
  the engraving, and the club's title count; the Final's handshake line rides along. The league's champion mail says
  how our spring ended. The Office's Cup collectible (existing `setCupFacts`) is unchanged.
- **Beards**: four scenes, a different one each spring.

### The missed-playoff spring
"No playoffs: the lottery is next": where the club finished, its real odds at first overall from `lotteryOdds`, where
it picks if nothing moves and how high a draw can take it, and the board's read against its target (or the rebuild it
signed off on). Continue plays the playoffs a night at a time and the screen can skip; the nightly digest now leads
with any series decided that night.

### Saves
`CareerSnapshot.playoffStory` (optional): the spring's series tallies, previews sent, rivalry mail sent, meetings held, the matchup setting to put back,
and the memories. Saves from before the overhaul load clean (tested), and a save made mid-spring before it does not
mail previews for series already under way.

## Samples (generated, generated league, after)

From `PA_RUN=1 PA_SEASONS=1 PA_CLUB=contender` on the generated league (one spring, untouched output):

> **Series preview: Aurora Northern vs Iron Lake** — 1st seed against 2nd: the Aurora Northern Lights host the Iron
> Lake Forge to start the Conference Finals. They met four times this season and Aurora Northern went 3-1. In goal,
> Yannick Anderson (.924 in 42 games) against Isaac Dahl (.915 in 35). Kasper Yablonski led Iron Lake with 59 points;
> Wyatt Olsen had 50 for Aurora Northern. Iron Lake are missing Anton Novak and Bjorn Virtanen. Sam Carver picks the
> Aurora Northern Lights, in 7. PuckModel gives Aurora Northern a 55% chance of winning the series.

> **Game 4: Loss 0-1 @ MPR · Lead 3-1** — … 3-1 Aurora Northern Lights. The Maple Ridge Timberwolves are facing
> elimination. Yannick Anderson has stopped 117 of 124 in the series (.944).

> **Game 5: Loss 0-5 vs HBP · Trail 2-3** — … The Harbor Point Anchors lead 3-2. The next game is an elimination game.
> 3 in a row for the Harbor Point Anchors, and the series has turned.

> **Game 6: Win 2-1 (OT) @ HBP · Series 3-3** — Sudden death at full strength, and the Aurora Northern Lights got there
> first. 2-1 in overtime. The winner came from the blue line: Valtteri Novak, at 1:28 of the second overtime. …
> 3-3. Game 7 is at home. Ulf Olsen has stopped 173 of 185 in the series (.935).

> **Iron Lake win Game 7 against Summit** — Seven games, and Iron Lake won the last one 2-1.

> **Colorado go out in seven** (imported league) — The season ends, 4–3 to the Minnesota Wild. Minnesota took Game 7
> 3-2 and the series 4-3. The handshakes took two minutes. Nathan MacKinnon stayed on the ice until the Minnesota Wild
> had gone down the tunnel, then went down his own.

## 3. Calibration (quick sim, the engine of every unwatched playoff game)

`PO_RUN=1 PO_SPRINGS=<n> [PO_MOD=<database.json>] npx vitest run src/engine/league/playoffCalibration.harness.test.ts --no-file-parallelism`

Targets are approximate modern-NHL playoff figures (2010-2024): playoff goals 0.90-0.97 of the regular season's rate,
20-25% of games to overtime, 3-5% to a second overtime or later, home teams 54-57%, the higher seed winning about 60%
of series, series lengths about 15/25/33/27% for four to seven games, 3-1 comebacks about one in ten, round-one upsets
about 45% between close seeds, 35% mid, 25% wide (1 v 8). Regular-season figures count a shootout winner as a goal.

Imported 32-team league (16-team field):

| metric | before (12 springs) | after (60 springs) | target |
|---|---|---|---|
| PO / RS goals per game | 0.822 | 0.880 | 0.90-0.97 |
| OT games | 25.9% | 23.5% | 20-25% |
| multi-OT games | 5.4% | 4.0% | 3-5% |
| home win % (RS 53%) | 56.7% | 55.5% | 54-57% |
| PIM / game (RS 13.9) | 14.22 | 12.58 | at or below RS |
| hits / game (RS 45.6) | 45.38 | 52.39 | 1.10-1.20 × RS |
| higher seed wins series | 62.8% | 63.6% | ~60% |
| length 4/5/6/7 | 13/28/31/27% | 16/27/30/27% | 15/25/33/27% |
| comebacks from 3-1 | 12.5% (n 96) | 11.0% (n 446) | ~10% |
| R1 upsets close / mid / wide | 57 / 38 / 6.5% | 49 / 37 / 23% | 45 / 35 / 25% |

Generated 16-team league (8-team field, 200 springs each):

| metric | before | after |
|---|---|---|
| PO / RS goals per game | 0.885 | 0.942 |
| OT games / multi-OT | 22.0% / 4.1% | 22.5% / 3.6% |
| home win % (RS 52.6%) | 54.2% | 55.3% |
| PIM / hits per game (RS 16.6 / 45.6) | 16.50 / 45.61 | 14.95 / 52.42 |
| higher seed wins / Game 7s | 69.6% / 26.9% | 69.9% / 24.3% |
| comebacks from 3-1 | 11.1% | 9.8% |

The regular-season columns are identical before and after: nothing in the regular-season path changed. The real
league still runs a little tight on goals (0.88; the playoff field's goalies are better relative to its own average);
raising the multiplier further would push the generated league above 0.95. The generated league's favourites stay
strong because its rosters are spread wider than the real league's.

## 4. Not done / for other owners

- **The watched engine** (`src/engine/agent`, another agent's area) plays through the shared game shell
  (`fullSim.runGame`), so it already reads the shared 0.88 playoff multiplier and repeated 20-minute overtimes; the
  shell now also takes the goalie run factor (`goalieRun`) in the playoffs. Its own playoff numbers (goals, hits under
  the intensity edge, overtime share) have not been measured here: that needs the agent engine's scorecard run with
  `rules: 'playoff'`. Reported, not changed.
- **3D dressing beyond the pregame card**: a playoff patch and a white-out crowd colour for the home team are render3d
  work; kept out to stay clear of the animation agent.
- **Voice**: B5.4 names playoff pressers for voice; the elimination/Cup presser still uses the existing text presser.
- **Prospect watch in a missed spring**: which of our prospects are still alive in junior and European playoffs.
- **Spring noise not touched**: the dashboard's news chips still quote regular-season streaks in the playoffs
  ("20th straight game without a point"), the fan blog's "First Round preview" names the round wrong on the 8-team
  field, and the board's in-season concern mail can still land on playoff day one. Other owners' areas.
- **Prose measurement**: the playoff pools are gated by `seriesStory.test.ts` (no unfilled slots, no banned tells, no
  regular-season talk, a dominance gate on the series line) and read through `playoffAudit.harness.test.ts`; the
  season-wide prose-audit harness was not re-run for this change.

## 5. How to check it

- `PO_RUN=1 PO_SPRINGS=200 npx vitest run src/engine/league/playoffCalibration.harness.test.ts --no-file-parallelism`
  (add `PO_MOD=<mods/nhl-ehm/database.json>` for the real league; `PO_FEEL=0` for the bare engine).
- `PA_RUN=1 PA_SEASONS=2 PA_MOD=<database.json> PA_OUT=<dir> PA_SAVE_DIR=<userdata>/saves npx vitest run src/engine/career/playoffAudit.harness.test.ts --no-file-parallelism`
  writes the spring's mail per club and app saves at the bracket, mid-series, a meeting and the end.
- `HOCKEY_USER_DATA=<userdata> HOCKEY_OFFSCREEN=1 HOCKEY_MUTE=1 node scripts/dev/playoffs-snap.mjs <outDir> <saveName>`
  photographs the dashboard, the Playoffs screen, an opened series, the meeting and the inbox from a save.
- `SNAP_SAVES=<dir> npx vitest run src/engine/career/playoffSnapSaves.harness.test.ts --no-file-parallelism` writes
  three saves (mid-season projection, second round, summer); then
  `HOCKEY_USER_DATA=<dir> HOCKEY_OFFSCREEN=1 HOCKEY_MUTE=1 node scripts/dev/playoff-bracket-snap.mjs <outDir> <save> <prefix>`
  photographs the bracket at 1366x768 and 1920x1080, an opened series and the stats tab, and reports page scroll and
  box overlaps in `<prefix>-facts.json`.

## 6. The scenes after the last horn (27 December 2026, Max's P1 to P3)

All of it is 3D, runs on the pregame's stage (`src/render3d/pregame/stage.ts`) after the winners' last look (`hornLook.ts`), in
every way of watching, and is skipped with the button, Space or Escape.

- **The facts** come from the career: `WatchedGame.after` (`src/engine/story/afterGame.ts`), only on the game that ends a series
  the GM's club is in. No draw is made for it and the sim's numbers do not move. Who gets the Cup after the captain: men whose career on
  file has no Cup first, then the most career games, then the oldest.
- **A series** ends in the handshake (`src/render3d/cup/handshake.ts`): two lines, bare hands, a word or a hug here and there, the goalies
  last, the two captains. About 26 s.
- **The Cup** (`cup/cupNight.ts`): won, the mob, a short handshake, the playoff MVP with his numbers, the captain, three more men, the team
  picture, about 59 s. Lost, 22 s: his own men watching from their blue line, the handshake, the Cup going up past their backs.
- **A final not seen to its end in 3D** (simulated, 2D, left early): the night is kept in the save (`hockeySoul.cupNight`) and played once
  over the shell (`CupNightHost.tsx`), then the mail about it opens.
- **The Cup and the award are ours** (`cup/props.ts`): a fluted two-handled bowl on an eight-sided foot, and a gold puck in a wreath.
- **Banner night** (`src/render3d/pregame/bannerNight.ts`): the next home opener, after the lights, in all three lengths. The banner hangs with
  the club's others in every later game, skipped or not.
- **Heads** (`cup/heads.ts`): hair, beards, champions' caps and smiles on the bought skater. The fallback skater keeps his helmet on.
- **A show that fails** is dropped and the game goes on (`dropShow`): banner night to the opening faceoff, the scenes after a game to the
  final screen, the Cup night closes. Test: `scripts/dev/show-guard.mjs`. It cannot catch the page or the graphics process dying.

How to look: `?after=series|won|lost[&won=away][&mvp=g]` and `?pregame=banner&titles=3` on the render test page;
`?after=series|won|lost|night` and `?banner=1` on the broadcast test page. `scripts/dev/render3d-harness/cup-hands.mjs` measures how far
every palm is from what it holds, the fastest hand or foot, and the nearest two men.

## 7. The nights (28 December 2026)

Every series of a round used to play on the same nights: eight games, then none. Now they take turns.

**What the NHL does.** Counted from the league's public schedule (`api-web.nhle.com/v1/schedule/<date>`, the playoffs of 2023, 2024,
2025 and 2026; dates and round numbers only):

| | 2023 | 2024 | 2025 | 2026 |
|---|---|---|---|---|
| first game to last, days | 58 | 66 | 60 | 58 |
| round 1: days it took, most games in a night | 15, 4 | 16, 4 | 16, 4 | 16, 4 |
| round 1: series opening on day 1 / 2 / 3 / 4 | 4/4/0/0 | 2/4/2/0 | 2/3/2/1 | 3/4/1/0 |
| round 2: most games in a night | 3 | 2 | 2 | 2 |
| round 3: most games in a night | 1 | 1 | 1 | 1 |
| last game of round 1 to the first of round 2, days | 1 | 0 | 1 | -1 |

In those 344 games no club played two nights running. From one game to the next is two days, and three about a third of the
time when the series changes rinks. The Final takes a second day off on most of its moves.

**The rules** (`src/engine/league/playoffNights.ts`, pure and seeded from its own stream):
- A round's nights are set when its pairings are, for all the games it may need, and kept on each series (`gameDays`).
- Round 1 opens two days after the season's last night, over two or three days. A later round opens one to three days after the
  round before it ends; no club starts one without two clear days. A round never starts before the one before it is over.
- At most half the series of a round play on a night: four, two, one. The Final is alone.
- A club plays every other day, with none, one or two second days off a series (two in the Final), only where the series moves. No back-to-backs.
- The Cup is won at least six days before the draft, whose date does not move. When a long season leaves too little room, the
  days off go first, then the staggered start, down to the length the playoffs had before.

**What reads the dates.** The career steps from night to night (`nextNight`), whoever plays. The GM's own next game has its own date
(`userPlayoffGame`): dashboard, calendar (the next game and those no result can cancel), match-day frame, the series page
(every date to come, "if needed" from the first that may not be), the gameday piece and the staff meeting (both on the eve), "stop
before our games", "to our next game". Injuries lose every calendar day, games missed are counted by date.

**Continue, press by press** (walked in the built app: `scripts/dev/playoff-nights-walk.mjs`, saves from
`playoffWalkSaves.harness.test.ts`). Between two of his own games it is two presses, as before: one closes the result and runs to
the match-day frame, one plays. The button names the date of his own next game, not the league's next night. While he is
playing, the scores of other series go to the Feed and a series that ends is a mail that does not stop him (`quiet`). Through and
waiting, he stops when his next opponent is known and when the round is over; Home names the opponent, or the two still playing
for it (`playoffWait`). Out of it, one press is one night, with its scores; the skip buttons run to the end of the round or the
draft lottery. He is out when he lost the last series he played, whatever he won before it.

**Old saves.** A round without `gameDays` is finished as it was, all its series together every other night; the next round gets nights.

**Measured** (`PN_RUN=1 PN_LEAGUES=6 PN_SPRINGS=100`, `playoffNights.harness.test.ts`: the same 600 springs of six generated 32-team
leagues, fatigue and injuries included):

| | before | now |
|---|---|---|
| round 1, share of days with 0 / 1 / 2 / 3 / 4 / 5 or more games | 46 / 2 / 3 / 3 / 3 / 42% | 2 / 11 / 18 / 29 / 40 / 0% |
| round 2, days with 0 / 1 / 2 / 3 / 4 games | 46 / 6 / 7 / 6 / 37% | 6 / 39 / 55 / 0 / 0% |
| round 3, days with 0 / 1 / 2 games | 46 / 10 / 44% | 14 / 86 / 0% |
| the Final, days with 0 / 1 game | 45 / 55% | 51 / 49% |
| from a game of a series to the next | 2 days | 2 days (83%), 3 (17%) |
| a club's last game to game 1 of its next round | 3 to 9 days | 3 to 14, half of them 3 or 4 |
| last game of a round to the first of the next | 3 days | 1 (30%), 2 (43%), 3 (27%) |
| last night of the season to the Cup, days: shortest / median / longest | 46 / 54 / 60 | 47 / 58 / 67 |
| series won by the higher seed | 60.7% | 60.5% |
| games won by the home club | 54.5% | 54.4% |
| series over in 4 / 5 / 6 / 7 | 21 / 29 / 27 / 23% (5.52 games) | 21 / 28 / 28 / 24% (5.54 games) |
| fatigue of the finalists' regulars before the Final | 25.5 | 21.2 |

The standard error of a winning share here is about half a point, of the average length about 0.01 game each. The rest rate matters: at 6
a day between series instead of 4 the finalists came in at 17.6 and series grew to 5.57 games, so 4 it is.
