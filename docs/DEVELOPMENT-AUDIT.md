# Development audit: is a player's future too easy to read?

Measured 2026-12-21 on `improve-loop` (1fc95095), the owner's complaint: *development is too
predictable from the hidden ceiling. A high-ceiling prospect almost always gets there; a low one
never surprises.* Real hockey has late bloomers, busts among top picks, players who plateau at
22, and slow-burn defencemen and goalies who arrive at 26.

**Verdict: partly.** The draft-slot table was already close to the NHL's (the scouting pass
fixed most of that), but once a player was in the league his path was close to fixed: nobody
under 29 ever lost a point in a summer, every skater from 26 to 28 changed by almost exactly
zero, everyone peaked at 25-26 whatever his position, and a man's league rank at 22 named his
rank at 27 (0.92). Development now has a per-player pace, a hidden drift, breakout and stalled
summers that lean on real levers, and prime years that move.

---

## Method

**Real NHL** (`K:/nhl-data/careers.mjs`, NHL stats API, 2005-06 to 2024-25, measurement only, no
data in the repo). Drafts 2005-2013, so every career has 12+ seasons observed. Every slot is one
pick per draft; a pick missing from the data never played and counts as a bust.
- *Regular*: 200+ NHL games. *Bust*: under 100.
- *Top*: 2+ seasons among a club's 6 forwards / 4 defencemen by ice time per game, or its
  starting goalie by games (40+ GP). *Star*: 2+ seasons as a top-32 scorer (F), top-16 ice time
  (D) or top-10 save percentage (G, 45+ GP).
- Peak age: the best two-season window (F points per game, D ice time, G save percentage) for
  careers seen at 23 or younger (G 25) and 31 or older.
- Persistence: rank correlation of a skater's ice-time percentile at 22 and at 27.

**Ours** (`src/engine/audit/devAudit.harness.test.ts`, gated `DEV_RUN=1`). The autopilot plays
14 seasons of the imported 32-club league (seed 2029, quick sim) and the fictional 16-club
league; every in-game draft is followed for 8+ seasons. Same definitions, with *ratings* in
place of ice time: top = 2+ seasons among the league's 6F/4D/1G-a-club best by overall, star =
the 1F / ½D / ⅓G-a-club best. Ice time carries coaching and injury noise that ratings don't, so
the real persistence and volatility figures are a ceiling on what ratings should show, not a
target.

`src/engine/audit/devCohort.harness.test.ts` (gated `DEVC_RUN=1`) is the seconds-long offline
companion: generated classes run through the real summer and in-season passes from 18 to 33.

Re-run:
```
DEV_RUN=1 DEV_SEASONS=14 DEV_TAG=<tag> DEV_MOD=<path to mods/nhl-ehm/database.json> \
  nice -n 15 npx vitest run src/engine/audit/devAudit.harness.test.ts --no-file-parallelism
DEV_RUN=1 DEV_VANILLA=1 ...   # the fictional league
node K:/nhl-data/careers.mjs  # the real table (outside the repo)
```
Reports: `docs/autopilot/dev-audit-base-<seed>.md` (old code) and `dev-audit-fresh-<seed>.md`
(final settings) for the four held-out seeds; `dev-audit-r5-<seed>.md` for the tuning seeds
(2029, 4711, 1234); `dev-audit-before-{mod,vanilla}.md` for the first look on 1fc95095.

`src/engine/audit/devLevel.harness.test.ts` (gated `DEVL_RUN=1`) ages the whole imported league
through the development passes for 14 seasons without playing games, about 13 seconds a seed. It
reproduces the *shape* of a change in league talent well and its size only roughly, so it ranks
settings; the autopilot runs decide.

## Before and after (imported league) against the NHL

Pooled over the four held-out seeds 7001-7004, 14 seasons each, with the settings frozen before
any of them was run on the new code (2026-12-21). "Before" is `improve-loop` at 6cda1989 with
the same harness.

Draft outcomes by pick (share of picks; about 70 picks in the 1-3 band, 3,000 in 97+):

| pick | regular: NHL / before / after | top-6F, top-4D, starter G | star | bust |
|---|---|---|---|---|
| 1-3 | 100 / 100 / 98% | 96 / 88 / 85% | 59 / 44 / 35% | 0 / 0 / 0% |
| 4-10 | 89 / 94 / 91% | 73 / 70 / 73% | 22 / 20 / 18% | 10 / 5 / 7% |
| 11-20 | 67 / 80 / 79% | 52 / 47 / 48% | 11 / 5 / 6% | 26 / 15 / 17% |
| 21-32 | 40 / 60 / 57% | 34 / 35 / 31% | 6 / 4 / 2% | 45 / 32 / 36% |
| 33-64 | 32 / 40 / 41% | 19 / 18 / 20% | 3 / 1 / 2% | 59 / 55 / 54% |
| 65-96 | 22 / 21 / 21% | 15 / 9 / 9% | 3 / 1 / 1% | 71 / 74 / 77% |
| 97+ | 12 / 9 / 10% | 6 / 3 / 4% | 1 / 0 / 0% | 83 / 88 / 88% |

| | NHL | before | after |
|---|---|---|---|
| Late bloomers: picks 97+ who became top-six F / top-four D / starter G | 7.1% | 3.2% | 4.6% |
| Rank corr., draft slot vs career value (picks 1-64) | 0.50 | 0.57 | 0.52 |
| Rank corr., hidden ceiling at the draft vs peak | (not observable) | 0.73 | 0.68 |
| Peak at 28+, F (players seen <=23 and >=31) | 38% | 1% | 18% |
| Peak at 28+, D | 35% | 1% | 18% |
| Peak at 28+, G (87-94 goalies) | 53% (15) | 45% | 56% |
| Median peak age F / D / G | 26.5 / 26.5 / 28 | 25.5 / 25.5 / 27.5 | 26.5 / 26.5 / 28.5 |
| Rank persistence, 22 to 27 (real: ice time) | 0.56 | 0.91 | 0.85 |
| Year to year: mean move in league percentile, 21-30 | 0.123 | 0.033 | 0.042 |
| Overall change at 26 / 27 / 28: SD across players | | 0.17 / 0.19 / 0.28 | 0.57 / 0.73 / 0.75 |
| Peak inside the own-player range (ages 17-25) | | 43-77% | 65-78% |

Talent level, the new code minus the old, per season and seed (14-season run means; the
uncertainty is the standard error over the four seeds):

| | run mean | SE | per seed | old code's own seed-to-seed spread | verdict |
|---|---|---|---|---|---|
| NHL mean overall, 40+ GP skaters | -0.00 | 0.06 | -0.02, +0.00, +0.14, -0.13 | 0.06 | level |
| Top-six forwards (6 a club) | **-0.27** | 0.08 | -0.26, -0.40, -0.04, -0.38 | 0.14 | **low, about 3 SE: known follow-up** |
| Top-four defencemen (4 a club) | -0.06 | 0.17 | +0.02, -0.28, +0.37, -0.35 | 0.21 | within noise |
| Starting goalies (1 a club) | -0.40 | 0.64 | -1.38, +1.23, +0.03, -1.48 | 0.55 | within noise (too noisy to judge) |
| Goals per team-game | -0.02 | | +0.01, -0.04, -0.02, -0.04 | | level |

The forwards' gap is 0 in the first four seasons, -0.4 to -0.5 in seasons 6-9 and -0.27 by the
fourteenth. On the tuning seeds the same settings gave forwards -0.05, NHL mean +0.22 (highest
+0.44, seasons 3-9), defencemen +0.15 and goalies -0.05. The coordinator accepted the forward gap
(2026-12-21): the peak-age realism is worth more.

## What changed

`src/engine/league/devPath.ts` (new), wired into `developPlayers` (offseason.ts) and
`tickInSeasonDevelopment` (inSeasonDevelopment.ts). One rule for every club: nothing reads who
owns a player; every input is something the player did or a lever every club has.

1. **Pace** (`Player.devPace`, years, -1.5 to +2.5): when he develops. An early developer takes
   more of his growth in his teens and stops at 24-25; a late one is raw at 20 and still growing
   at 27-28. Defencemen run 0.5 years later on average, goalies 0.1 (on a base peak of 28). The
   in-season budget, the youth ceiling drift and the shown ceiling (`agedPotential`) all read his
   development age (age minus pace), so a 25-year-old late bloomer still shows upside and still
   has it. Integrated over a career every pace lands within a few points of the same share of his
   ceiling: pace is timing, not destiny.
2. **Drift** (`Player.devDrift`, SDs): which way his ceiling heads while he is young, 1.2 points a
   year per SD through the existing yearly drift (leaning down 0.45 SD for forwards, 0.25 for
   defencemen, up 0.1 for goalies, to hold the talent level), alongside work ethic, production and luck. It is
   what lets a third-rounder keep climbing past what anyone saw at 18, and a can't-miss kid stall.
3. **The development year**: each summer in his growth window, a breakout (growth x1.4 and a
   higher ceiling) or a stall (growth x0.3 and a lower ceiling), 10% and 14% at the heart of the
   window, leaning on: games played, his season against par, the locker room / mentor / coaching
   multiplier, morale, a long injury carried into the summer, and work ethic. Games are his share
   of his own club's schedule in whatever league he plays (50 of 52 in Germany is a full year; a
   goalie's 38 starts are a full year), and a league the game does not simulate, or a pick with
   no club, reads as neither a full year nor a lost one. An unrated personality trait (1 in an
   imported database) does not count against work ethic.
4. **Prime years**: from his own peak to 30 (goalies to 33), a career year (a few points found)
   or a lost step (a point or two off most attributes), 9% / 26% at par (skaters 18% / 12% since the second pass; a prime season reads
   well above par on production, so the levers lean it toward the career year), the levers counting
   60% as much as for a kid and the odds tilting toward the lost step from 28.
5. **The level held**: more spread in who develops lifts the top of the league by itself, so the
   summer growth rate is 0.88 of the old for forwards and 0.85 for defencemen, a fifth of it past
   the usual stopping age, and above 77 any rise in a ceiling shrinks (half at 84, under a fifth
   from 88).
6. A ceiling never falls below what he already is (it could before, per attribute).
7. **The range tells the truth**: `developmentSpread` (ceilingRead.ts) now carries the measured
   spread of the peak around the hidden ceiling (9 at 17, 8 at 18, 6.5 at 19 ... 3.5 at 23-25,
   2 in the prime). The old values were narrower than development already was.
8. **The profile says why**: for his own players the GM sees the last summer that was not a
   steady one under the potential stars, with the lever behind it ("Breakout summer, 2028 · He
   played all season, and it showed." / "Lost year, 2028 · He didn't get enough games."); the
   tooltip says which way his ceiling moved only when it did, in all seven languages. Breakouts name the strongest lever that pushed up, stalls the
   strongest that pushed down, or nothing when no lever leaned.

Determinism: pace and drift are drawn once from the career's seeded stream (off the main stream,
per player) and stored, so they differ between careers on the same database; each summer's roll
comes from a per-player stream derived from one draw of the summer Rng. Old saves: both fields
are optional and filled the first time a development pass sees the player.

## The outlook (Development page, 2026-12-23)

The Development column says where a young man's summer is heading if his season goes on like this,
and why: "Needs games or he stalls", "Has to produce or he stalls", "On track", "Producing, big
summer ahead", "Close to his ceiling", with his games out of his club's under it. It is
`developmentOutlook` (devPath.ts), and it runs the summer's own functions (`devYearOdds`,
`seasonGrowth`, `gamesGrowth`, `personaGrowth`) on the summer's own inputs, with his games carried
forward at the share he has had. The call is his expected growth rate against an ordinary full
year: under 0.80 stalls, under 0.93 behind, 1.10 and up a big summer; the lever named is the one
moving it most. It shows from his club's tenth game and never in the summer itself. The breakout and
stall rolls stay rolls: it is the lean, not the result.

Proof (`devOutlook.harness.test.ts`, fictional world, seed 2029, the calls made at 60% of the season,
22,565 calls over three summers; growth in overall points that year):

| age | told he stalls | on track | big summer ahead |
|---|---|---|---|
| 17 | +1.80 (1734) | +2.91 (809) | +4.25 (586) |
| 18 | +1.24 (1519) | +2.42 (846) | +3.57 (794) |
| 19 | +0.96 (1313) | +2.08 (796) | +3.18 (1031) |
| 20 | +0.77 (1252) | +1.69 (793) | +2.90 (1287) |
| 21 | +0.80 (497) | +1.48 (371) | +2.60 (1053) |
| 22 | +0.64 (384) | +1.31 (301) | +2.13 (921) |
| 23 | +0.52 (198) | +0.89 (202) | +1.44 (513) |

At equal age a "stalls" call grows 1.07 less than "on track": 0.50 less when the reason is games, 1.51
for production, 0.56 for work ethic. Lost years came to 16% of the first group and 9% of the second.

Run again after the second pass (seed 4242, 20,244 calls, three summers): stalls / on track 1.68 / 2.93 at
17, 0.95 / 1.96 at 19, 0.86 / 1.49 at 21, 0.60 / 0.88 at 23, and in the right order at every age between.

## Second pass (2026-12-23): the shipped league, and later peaks

**Measured first, on the league players actually get** (`generateFictionalWorld`; the first pass was tuned on
the import). There the talent level was falling, not 0.27 low: top-six forwards 79.6 to 78.2 over 14 seasons.
The cause was the par table (`PRO_PAR_*`), fitted on the import: the fictional world scores less for the same
ratings, so the median prime player read at 0.83 of par and got the under-performer's summer.

1. **Par is the league's own.** `readProParScale` (career.ts) compares what NHL skaters scored this season
   with what the table says their ratings score, and scales par by it. Worked out at each summer, never
   saved, so old saves need nothing. 1 until the league has played 5000 skater-games.
2. **Prime years.** Career year / lost step 0.11 / 0.17 -> **0.18 / 0.12** at par, turning 15% a year past
   27 (`PRIME_LATE`). Goalies keep 0.09 / 0.26 and 20% / 25%.

14 seasons a row through the real career:

| | seed | peak 28+ F | peak 28+ D | top-six F, first -> last | NHL mean | goals / team-game |
|---|---|---|---|---|---|---|
| NHL | | 38% | 35% | | | |
| Fictional, before | 7001 | 19% (302) | 22% (174) | 79.62 -> 78.18 | 73.55 -> 72.14 | 3.11 -> 3.06 |
| Fictional, par only | 7001 | 22% (332) | 25% (175) | 79.63 -> 78.23 | 73.50 -> 72.62 | 3.11 -> 3.02 |
| **Fictional, after** | 7001 (tuning) | **37%** (323) | **36%** (156) | 79.63 -> 79.38 | 73.50 -> 73.10 | 3.11 -> 2.99 |
| **Fictional, after** | 8101 (held out) | **39%** (326) | **39%** (143) | 78.92 -> 78.76 | 72.99 -> 72.63 | 3.06 -> 2.94 |
| Import, before | 7002 | 26% (300) | 20% (151) | see below | | |
| Import, after | 7002 | 40% (77) | 40% (35) | see below | | |

On 8101 the forwards dip to 77.3 in the fifth season before they come back; there is no "before" run on that
seed to say whether the dip is the seed's.

On the import, one seed, first ten seasons (the "after" run ended there, so its peak shares rest on few
players): top-six forwards average 79.62 against 79.30 without this pass and 79.40 on the code the -0.27
was measured from, so the forwards now sit **+0.22** instead of -0.27. The gap to the same code without
the pass grows to +0.7 (NHL mean +0.5) by the tenth season. Goals are the same (3.09 against 3.13). One seed
cannot tell that from noise (seed-to-seed spread 0.14 for top-six forwards), but it leans high.

## Gates

- Talent level and scoring: see the table above (four held-out seeds).
- `seasonSanity.test.ts` passed on the first version (no issues flagged).
- Tests: `devPath.test.ts` (pace bounded, stored once, deterministic; D later than F, G latest;
  the levers move the odds; ice time read on his own club's schedule and neutral when nobody
  counted; an unrated personality is average; odds and moves bounded; one ceiling spreads into
  busts, arrivals and a few who beat it; games beat the press box; the recorded reason is true).
  `devGames.career.test.ts` plays a season through the real career with junior, college,
  European and unsimulated leagues and checks what the summer pass was handed.
- Changed tests, no bound widened: lever twins in `offseason.test.ts` now share an id so pace,
  drift and the summer roll are the same man's (the established practice there); "holds ratings
  flat through the plateau" and "leaves established ceilings untouched" now assert the new truth
  (most of the prime holds, a move is always a recorded summer; a 26+ ceiling moves only with a
  career year); "never past potential" checks the ceiling after the summer, since the ceiling
  itself moves; the boom/bust drift test now plays 45 games a season instead of 0: with 0 it
  failed its 40% bust limit (45%), because zero games is now a lever that stalls a kid. One
  tuning candidate broke the new "most get near the ceiling" guard (median 65, limit above 65);
  the settings were moved, not the guard.

## Open

- **Level on the import**: top-six forwards now read about 0.2 high on one seed (second pass). Two more
  import seeds would settle it; the knob is `DRIFT_OFFSET.F`.
- **Work ethic in the growth rate**: the older growth formula still reads an unrated personality
  (1s in the import, most teenagers) as the lowest work ethic. Changing it moves calibration.
- **Persistence is still high** (0.85 against 0.56 on ice time). Some of the real gap is usage
  noise ratings don't have; how much is unknown. More prime volatility moved the league level.
- **Late bloomers 4.6% against 7.1%**, and top-3 picks become stars 35% of the time against 59% (44% before).
  The first leans on how draft classes are generated (the ceiling distribution of a class), not on
  development.
- **The shown ceiling is optimistic at 22-25**: the peak lands 2-4 points under `agedPotential`
  on average (the youth upside bonus and the 25-30 fade). The range now covers it; the mid (the
  stars) still reads high. Fixing it moves every valuation in the game; left for a valuation pass.
- **Ice time in minutes**: development reads games, not minutes (audit memo, 2026-12-20).
