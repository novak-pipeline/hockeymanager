# Stories in the numbers

Status: proposed 2026-12-21. Max: the Spreadsheet Sports Hockey YouTube channel (youtube.com/@spreadsheetsportshockey,
"hockey analytics, but make it cinematic") is "the types of analytical interesting things (and how they're visually
depicted) I want for our game, because it finds the stories in the numbers."

Reference only: we take the *format* (one question, a model, a visual reveal), in our own words and visuals, about
our own sim's league. No footage, text, branding or charts copied. Studied from the channel's video list (titles,
thumbnails); the videos themselves not yet watched (no-audio rule: watch muted, or Max shares stills).

## What the format is

Every piece is **one sharp question, answered with a custom measure, revealed visually, ending on a surprise.**
From the channel's titles, the question shapes that work:

| Shape | Their example (title) | In our game |
|---|---|---|
| Who is REALLY the best X | best defenceman, best rookie | our own composite, top 10 counted down |
| A model for a trait | laziest, hardest-working, most consistent, most average | built from sim events (shifts, backchecks, effort, variance) |
| Luck | unluckiest team in history, luckiest player ever | goals vs expected, save% vs expected, one-goal games, PDO |
| Did something happen | did a player quit on his team | form split around an event (trade request, contract, benching) |
| Who won the trade | a real trade re-scored | trade tree, value delivered by both sides over years |
| The odds | a goalie scored: the odds | rarity of an event in our league's history |
| Records and firsts | nobody since 1996, a 108-year record | record watch against our league history |
| Is it sustainable | a scoring pace | pace vs regression to his true level |
| Rank everyone | a model ranks all 32 teams | power ranking with its parts shown |
| Arcs | undrafted to Cup champion | a career told through its numbers |
| Markets and money | how small markets survive | club finances, attendance, cap |

## How he builds a model (studied 2026-12-21 from two transcripts, muted; own words)

Every video is the same engine, and it is the storytelling, not just the maths:
1. **Ask a loaded question** ("laziest player", "unluckiest career") and give the obvious answer first.
2. **Version 1 is the naive measure** (miles skated per 60; great but no Cup). It names a famous player.
3. **Each new version fixes one flaw, out loud,** and the leaderboard reshuffles: remove the power play; compare to
   the same season; add intensity, not just distance; then "give every player his excuses": a second model predicts
   what he *should* do from age, role, ice time and team, and the story is the **gap between actual and expected**.
4. **Test that it is real:** does it repeat year to year (correlation 0.83 vs 0.09 when shuffled); a backtest that
   hides a season and predicts it; calibration (said 12%, happened 11.7%).
5. **Stress-test his own choices:** 10,000 runs with random weights and pools; "first in 79.5% of them".
6. **Simulate the counterfactual:** replay a career 10,000 times ("86% of the time he wins a Cup; he won zero").
7. **Count down the final five, then the reveal,** with one human detail, an archive call, and a fair caveat
   ("tracking can't tell won't from can't"; "it isn't costing his team much").

The maths is ordinary: percentiles within a role, a regression for "expected", year-over-year correlation, shuffle
tests, backtests, Monte Carlo. What makes it land is the versions reshuffling the leaderboard and the twist.

## Can we build them? Yes, and better than he can

He works from public tracking data. We own the whole simulation: every shift, every stride in the full engine,
every shot's quality, the true talent behind the luck, every season of the save's history. So:
- **Expected vs actual** (the core of every model) is exact for us: we know the true shot quality and the true
  ability, so luck, effort-for-role, and over/under-performance are measurable, not estimated.
- **Monte Carlo is free:** we can replay a player's or a team's season thousands of times with the quick sim.
- **Backtests** run on the save's own past seasons.
- Fog of war still applies on screen: findings use public stats and our scouts' reads, never hidden ratings, even
  though the sim knows them.

Starter models: Effort for role (from the full engine's skating and shift data), Luck (goals and saves vs expected,
one-goal games, injuries, running into the champion), Most consistent (game-to-game variance vs role), Who won the
trade (value both sides got, season by season), The odds (rarity in league history), Is it sustainable (pace vs
true level, simulated), Rank every team (model with parts shown), Unluckiest career (counterfactual Cups).

## How it lives in the game

Max, 2026-12-21: "I want them in the Feed, from our analytics staffer; you can request reports from him on teams or
even specific players or comparisons between two players; I want Data Hub better; it can all feed into Season
Wrapped; it should improve the entire system; data is our friend for finding the stories."

0. **Two sources, kept apart (Max, 2026-12-21, correcting the above):**
   - **Our analytics staffer works only for us.** His reports are private to the club: on our team, on any team or
     player using the league's available data, or comparing two players. The GM requests them; they take a day or
     two, scale with his quality, carry his learnable biases, and feed our meetings, trade and contract talks,
     scouting records, the draft room and the Data Hub. They never appear in The Feed.
   - **The Feed carries public analytics** from the league's media (a fictional analytics writer or outlet), only
     the most interesting findings, about any club, written for fans. Public pieces can be wrong in ways our
     staffer would catch, and the GM can ask our staffer to check one ("run that luck model on us").
1. **"The Numbers" column in The Feed:** the public writer's best finding of the week, league-wide.
2. **The GM's own analytics staffer** brings the same kind of finding into meetings (meetings design: a take
   backed by a chart, which he can be wrong about; his bias is learnable like anyone's).
3. **Data Hub "findings".** The Data Hub surfaces 2-3 live findings about the GM's own team ("your third line is the
   unluckiest in the league: 41 expected goals, 28 scored") that open into the full interactive chart.
4. **Season Wrapped** uses the same pieces for the year's best stories.

## Visual language

Cinematic, not a dashboard: one chart per finding, built to be read in five seconds, then explored.
- **Countdowns:** a top-10 that reveals 10 to 1, bars growing in.
- **Scatter with named outliers:** everyone as faint dots, the story's players lit and labelled; drag to see others.
- **Expected vs actual:** two lines (or bars) with the gap shaded and labelled "luck".
- **Before / after:** a rolling line with the event marked as a vertical rule.
- **Odds:** a field of dots where one is lit ("1 in 2,300").
- **Race:** a record chase as a line racing a ghost line (the old record holder's pace).
- **Trade tree:** both sides' value flowing over the seasons.
- Typography over chrome: a big number, a short headline, team colours as the only colour.
- Motion rules as the draft and meetings screens: quick, reveals allowed longer, reduced-motion respected, no audio.

## Rules

- **True to the sim, always.** Every number from the save's real data; the question is only asked when the answer
  is interesting (a finding has to clear a surprise threshold, or it is not published).
- **Fog of war:** public stats are fair game; hidden ratings never appear; anything about potential is our scouts'
  read, labelled as such.
- **Game-writing skill** for every line; findings never repeat a shape two weeks running.
- **Measures we invent are explained in one line** under the chart ("expected goals: how often shots like these
  go in, league-wide").

## Build order

1. The measures the sim can already produce (luck: goals vs expected; pace vs true level; streaks; records;
   trade value over time), each as a pure function over saved stats, with tests.
2. A finding generator: scores every candidate finding for surprise and relevance to the GM, picks the week's best.
3. One chart component per shape above (countdown, scatter, expected-vs-actual, before/after, odds, race).
4. The Numbers column in The Feed, then Data Hub findings, then the analytics staffer in meetings.

## Open calls for Max

1. Decided: our analytics staffer is private to the club; The Feed's public pieces come from a league analytics writer.
2. Chart style: the browser pane was too narrow to study the frames; stills from Max or a wider pane would help.

## As built: the first round (2026-12-23)

**Where it is.** Models, finder, words and reports in `src/engine/story/numbers/`; the career side (facts, the weekly
turn, filing reports) in `src/engine/career/numbersDay.ts`; one chart component per shape in
`src/renderer/components/numbers/`. The save keeps a small desk (`CareerSnapshot.numbers`), and `SeasonStats` gained
`xg` / `xga` so a man's own finishing record builds up season by season.

**What the player sees**

- The Feed: PuckModel (the league's analytics account that was already there) posts a chart about once a week from 16
  games in, any club. Never last week's shape, never the same subject twice in a season, a trade once in a save.
  It stays under the inbox bar.
- Data Hub (our own club, from the sidebar) opens on two or three live findings about us, the public column beside
  them, and the analyst's desk. "All the numbers" is the page that was there before.
- Reports: a club, a player, or two players side by side; one or two days; up to three on the desk; it comes by mail
  from the data analyst and is kept (last 24). The rating sets how far down the versions he goes, a stable lean
  (results, chances, record) sets what he trusts. He writes down a range, it is graded when the season ends, and his
  hit rate and lean are shown once there are calls to show.
- No analyst: the page says so, shows the public column, and links to the hiring list.
- Season Wrapped: one card on our club, one on the league, each with its chart.

**The models, and whether they say something true.** Measured on whole simulated seasons with
`numbersMeasure.harness.test.ts` and `numbersEval.harness.test.ts`: the fictional league (seed 2029, three seasons)
and the real rosters (seed 2031, two seasons, taped before reports were added). Shuffled pairs give about 0.

| Model | What was asked of it | Fictional | Real |
|---|---|---|---|
| Finishing luck (3 versions) | the gap repeats, half to half (low means luck) | r 0.12 | r 0.15 |
| | goals still to come: from goals so far, then from the model | 0.57, 0.68 | 0.64, 0.73 |
| | told "hot", then scored less often | 94% of 69 | 90% of 41 |
| Pace | average miss: the plain pace, then the model | 4.9, 3.5 goals | 5.0, 4.0 goals |
| | landed inside the "eight in ten" range | 83% | 80% |
| Clubs against their play | points still to come: from points so far, then from play | 0.59, 0.70 | 0.72, 0.71 |
| Price against points | the gap repeats, half to half (forwards, defense) | 0.54, 0.52 | 0.72, 0.68 |
| Goalies (3 versions) | goals kept out repeats, half to half, then year to year | 0.05, 0.33 | 0.01, 0.29 |
| Who won the trade | side ahead after one year still ahead after it | 14 of 18 | too few deals |

Read honestly: finishing, pace and price earn their keep. On the real rosters the club model is no better than the
points table, so a club story says what happened and makes a small claim about what comes. Goals kept out says who
had the year, not who will have the next one, and its caption says so. The trade sample is small.

**Dropped as noise:** game-to-game steadiness (r 0.01) and "his hot month will carry on" (his own season rate
predicts the next month better than the month does).

**Left out on purpose:** a trade is not scored while the side that is behind still holds picks from it, and a price
is not called bad when its going rate is more than anybody scores.

**Cost.** After three fictional seasons with a report asked for every week the save is 46.3 MB of JSON against 46.0
(5.99 MB on disk against 5.92); two real-roster seasons, 80.9 against 80.7 (9.83 against 9.77). A day costs under a
millisecond more, and the weekly column 30 to 80 ms on the one day it writes.

**Not in this round:** odds and race charts, reruns and what-if sims, the analyst using findings in staff meetings,
trades, contracts and scouting. Prose: `proseAudit.harness.test.ts -t "numbers"`; over two seasons
the game's repetition index is 1.71 with the column and 1.74 without it.
