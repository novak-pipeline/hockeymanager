# Scouting accuracy: is it too easy to find gems?

Measured 2026-12-20 on `improve-loop` (8fa5c655), the owner's question: *"do you think it's too easy for
our scouts to find gems / high potential players?"*

**Verdict: yes, it was far too easy.** Three things stacked up:

1. **The read went exact.** Once the department's knowledge of a kid reached 95, the profile, the stars,
   the role and the board all showed his hidden ceiling to the point. A league-typical staff (17–20
   scouts) reached that on about half the draft class by draft day.
2. **The AI clubs never scouted.** Every other club drafted on the public book plus noise, so kids the
   book underrated sat there in rounds 3–7 every year for anyone who could read the truth.
3. **Development pays out the hidden ceiling closely** (rank correlation 0.88 between the ceiling at 18
   and the peak). So a read that matches the ceiling is a near-perfect pick list.

A GM who drafted by his scouts' stars turned **75% of his round 3–7 picks into NHL regulars**. Real NHL
rate: 10–20%. The clubs drafting on the public book in the same sim: 13%.

---

## Method

`src/engine/career/scoutingAccuracy.harness.test.ts` (gated, `SA_RUN=1`; excluded from the suite like
every `*.harness.test.ts`).

- **World**: the imported 32-team database (real 2026 class and the real kids behind it), quick-sim.
- **Runs**: seeds 2029, 77, 4242 × three scouting budgets × four seasons = **36 draft classes**
  (~255–278 eligibles each).
  - `small`: three average scouts (rating 64, judgment 68), the fictional league's stock staff.
  - `typical`: the club's own staff as imported (20 scouts; the league median is 17, mean rating 57).
  - `maxed`: twelve elite scouts (rating 92, judgment 95).
  Scouts stay on their default brief (the draft class, youth); no trips, no watch list.
- **Each draft day, before a pick**, the harness files every kid: department knowledge, read accuracy,
  the ceiling the profile shows, its stars, the hidden truth (`agedPotential`), the public rank and the
  board value (the formula Your Scouts' Board sorts on).
- **Outcome**: each class is developed offline to age 26 with the real offseason pass
  (`developPlayers`: devArc, ceiling drift, growth) three times with different luck; the peak rating is
  the outcome. An **NHL regular** = peak at or above the league's 18th-best skater per club (median
  over clubs; 62 in these runs) or 2nd-best goalie (67).
- **Draft sim**: a 7-round, 32-club draft, the GM at every slot in turn; AI clubs take the best of
  their own board. GM strategies: his **board** (department value), his scouts' **shown** ceiling
  (stars), the **public** book, the hidden **truth** (an oracle, the ceiling of what scouting could
  ever give), and **random**.
- In-career cross-check: at the end of each run, every filed class's real rating after the remaining
  seasons, against the read.

The offline outcome leaves out the in-season development pass and production feedback; it treats
every kid the same, which is what a comparison of reads needs. The in-career check is the sanity test.

## Before (8fa5c655)

| | small (3 avg) | typical (20) | maxed (12 elite) |
|---|---|---|---|
| top-100 public prospects at knowledge ≥95 on draft day | 12% | 51% | 46% |
| day half the top 100 reached 95 | never | day 165 | day 144 |
| shown ceiling **exactly** the hidden truth (top 224) | 17% | 57% | 50% |
| average miss, shown vs truth (overall pts) | 4.5 | 2.0 | 2.4 |
| rank corr. with peak: shown ceiling | 0.75 | 0.83 | 0.81 |
| rank corr. with peak: our board | 0.57 | 0.61 | 0.60 |
| rank corr. with peak: public book | 0.51 | 0.52 | 0.51 |
| rank corr. with peak: hidden truth (oracle) | 0.88 | 0.88 | 0.88 |
| real gems (top-10% peaks) flagged 4★+ pre-draft | 67% | 72% | 72% |
| 4★+ flags that bust (never a regular) | 16% | 13% | 13% |
| GM by **stars**: regulars R1 / R2 / R3+ | 93 / 93 / **75%** | 89 / 90 / **69%** | 89 / 94 / **68%** |
| GM by **board**: R1 / R2 / R3+ | 82 / 66 / 52% | 95 / 91 / 45% | 84 / 75 / 43% |
| GM by **public book**: R1 / R2 / R3+ | 80 / 42 / 13% | 82 / 40 / 13% | 82 / 40 / 14% |
| GM at **random**: R1 / R2 / R3+ | 18 / 13 / 10% | 19 / 14 / 9% | 19 / 14 / 10% |

Real NHL: first-rounders ~60–70% reach 200 games, rounds 3–7 ~10–20%. The public book sits right on the
real late-round rate; a GM who reads stars beat it fivefold.

What was fine: the public book (rank corr. ~0.51 with outcome, the real draft-research band is
0.40–0.50), knowledge growth (a thin staff really does know little; a big one learns the top of the
class by mid-season), and scouts' personal eyes and splits (docs/SCOUTING-AUDIT.md).

## What changed

**1. The read is never exact.** `src/engine/league/ceilingRead.ts` is the one place a ceiling read is
made, for anyone outside the organisation. Two things stand between a scout and a kid's peak:

- *The read*: every department misjudges a little. The miss (`readError`) falls from 10 overall
  points for a kid nobody has seen toward a floor of 3.2 (perfect judgment) to 5.2 (judgment 50) as
  knowledge grows. It never reaches zero: a kid the whole staff watched all year is still misread by
  a few points, and a sharper eye misreads less. The miss is fixed per player (hashed from his id),
  so the read does not jump around from screen to screen.
- *The future*: how he develops (devArc, ceiling drift, late growth) is not on the tape. That
  spread is wide at 17–18 (±6 points) and narrows with age, near closed by 26.

The profile, draft board and scout report show the **mid** as the stars and the role, and a
**range** (`lo`–`hi`, the read's miss and the future combined) with a confidence word: *A guess,
Early read, Fair read, Strong read, Proven*. Your own players keep their true ceiling (your
coaches see them every day); their range is the future alone.

**2. Scouts disagree, and the read carries their bias.** The per-scout eyes (loves, doubts, home
region) and the room's splits were already in (docs/SCOUTING-AUDIT.md); they now sit on top of a
department read that is itself off by a few points, so a room that agrees can still be wrong.

**3. Late bloomers nobody saw.** Unchanged development, now visible: the truth itself only ranks
peaks at 0.88, and a kid read at 3★ whose development runs hot still turns into a player. The range
says so up front.

**4. The other 31 clubs scout too.** `clubReadRank` gives every AI club its own read of the class
(knowledge 60–100 and judgment 0.45–0.95 from its department's quality), and its draft rank leans
from the public book toward it by 42% (weakest department) to 68% (elite). Good clubs take the kids
the book underrates; poor ones mostly follow the book. This is what ends the free third-round gem:
the talent the book missed no longer reaches pick 80 for anyone with eyes.

Not changed: development itself, the public book, knowledge growth, scouting budgets and costs.

## After

Same seeds, budgets and method. AI clubs draft on their own reads (as the game now does).

| | small (3 avg) | typical (20) | maxed (12 elite) |
|---|---|---|---|
| top-100 public prospects at knowledge ≥95 on draft day | 12% | 52% | 47% |
| shown ceiling exactly the hidden truth (top 224) | 6% (a rounding coincidence) | 9% | 9% |
| average miss, shown vs truth | 6.2 | 4.6 | 4.7 |
| shown range: width (overall pts) | 22 | 19 | 19 |
| shown range: real peak inside it | 85% | 83% | 84% |
| rank corr. with peak: shown ceiling | 0.69 | 0.76 | 0.75 |
| rank corr. with peak: our board | 0.56 | 0.62 | 0.60 |
| rank corr. with peak: public book | 0.51 | 0.54 | 0.52 |
| in-career check (3 real seasons on): shown vs public | 0.65 vs 0.58 | 0.71 vs 0.59 | 0.70 vs 0.59 |
| real gems flagged 4★+ pre-draft | 66% | 65% | 67% |
| 4★+ flags that bust | 20% | 14% | 17% |
| AI clubs' own picks: regulars R1 / R2 / R3+ | 91 / 48 / **12%** | 93 / 48 / **13%** | 93 / 50 / **13%** |
| GM by **stars**: R1 / R2 / R3+ | 100 / 96 / **26%** | 98 / 83 / **31%** | 94 / 82 / **31%** |
| GM by **board**: R1 / R2 / R3+ | 68 / 54 / 23% | 87 / 72 / 27% | 92 / 77 / 25% |
| GM by **public book**: R1 / R2 / R3+ | 71 / 10 / 0% | 76 / 7 / 0% | 75 / 13 / 0% |
| GM at **random**: R1 / R2 / R3+ | 19 / 11 / 4% | 18 / 13 / 4% | 19 / 12 / 4% |
| GM with the hidden truth (oracle): R3+ | 38% | 40% | 41% |

Reading it:

- **Late-round gems went from routine to earned.** A GM reading his scouts turns about 3 in 10
  third-to-seventh-rounders into regulars (was 7 in 10). The AI clubs now sit at 12–13%, right in
  the real 10–20% band. The GM still beats them roughly twofold, because he is the one reading his
  own scouts' board at every pick; a real club picks once a round, so the sim is his ceiling.
- **Good scouting clearly beats none.** Public book 0% late, random 4%, small staff 23–26%, big or
  elite staff 25–31%. The board strategy separates budgets most in rounds 1–2 (68/54% with three
  scouts against 92/77% with twelve elite ones).
- **The read is honest.** The real peak lands inside the shown range 83–85% of the time; one kid
  in six beats or misses it, which is where late bloomers and busts come from.
- **Gems are still found.** Two in three of the class's real top-10% were flagged 4★+ before the
  draft (was 67–72%); a 4★+ flag busts 14–20% of the time (was 13–16%).

## Open

- Development is close to deterministic given the hidden ceiling (truth ranks peaks at 0.88; the
  in-career check agrees at 0.82). Busts and late bloomers come mostly from the read now, not the
  kid. A wider development spread would make the range matter more, but it moves calibration;
  left for a development pass. **Done 2026-12-21 (docs/DEVELOPMENT-AUDIT.md):** development paths
  (pace, drift, breakouts, stalls, prime years) bring the in-league ceiling-to-peak rank down
  from 0.75 to about 0.66, and `developmentSpread` now carries the measured future spread (8 at 18,
  3.5 at 23-25), so the shown ranges are wider and honest about it.
- In rounds 3–7, budget barely separates (small 26% vs maxed 31% by stars). Knowledge saturates
  on the top of the class with any staff; the late-round edge is mostly the AI clubs' reads. A
  scouting budget that buys depth in the class (more kids seen, not the same kids seen more) is the
  natural lever.
- The public-book GM gets 0% late regulars: the AI clubs now take everything the book underrates.
  Real, but harsh for a player who never opens Recruitment. Autopilot drafts on the staff board,
  so this only bites a GM who drafts by the public column on purpose.
- The draft sim gives the GM every slot; it is an upper bound on what one club can take.

## As built 2026-12-22: late rounds in both worlds

The feeder-league work reported the import at 63% (GM by stars, rounds 3 to 7) against the 31% above, and the
fictional world at 99%. Three causes, each measured.

**1. Most of the import's "drift" was the report, not the game.** The report defaulted to AI clubs drafting on the
public book. The 31% was measured with `SA_AI=own`, the clubs on their own reads, which is what the game does.
The original 2026-12-20 class files, re-reported with only that option changed, give 31% (`own`) and 61%
(`public`). The harness now files every club's real board (`teamDraftBias`) and uses it by default. Never compare
a `public` report with an `own` one.

**2. A smaller part was real.** Same harness, import, typical staff, seeds 2029 / 77 / 4242, four classes each,
regulars from rounds 3 to 7 (range over the seeds):

| | ad91e7a9 (12-20) | 7d502033 (development paths) | a1ba59bd (before this) | Now |
|---|---|---|---|---|
| AI clubs | 13% [10-15] | 18% [17-19] | 19% [19-20] | 20% [18-22] |
| GM by stars | 32% [29-36] | 36% [28-44] | 40% [39-40] | 37% [33-39] |
| GM by board | 26% [16-32] | 34% [33-36] | 25% [16-29] | 29% [26-35] |
| Public book | 0% | 1% | 2% | 0% |
| Random | 4% | 8% | 10% | 11% [10-13] |
| Miss of the read, thin file / full file | 9.0 / 3.6 | 8.8 / 3.6 | 7.0 / 5.4 to 6.7 | 8.3 / 5.2 to 6.6 |

Development paths let more late picks grow into players: that is where the AI clubs' and random's rise comes from,
and the clubs stay inside the real 10 to 20%.

**3. Scouting had stopped paying.** The realism pass (16856f87) made a thin read lean toward "his current game plus
what a kid his age usually adds", but took the hidden current rating. A kid seen once read as truly as one watched
all winter. The lean now uses the fogged current game the profile shows (`seenCurrent`), and trusts it less the
thinner the file is.

**The fictional world** had a different fault: its big league was generated at 55 overall while its kids came from
the import's talent curve, so ordinary kids cleared the bar. `BIG_LEAGUE_LEVEL` (`src/data/fictionalWorld.ts`) opens
it at the import's level: men about 71 overall and 28 years old, goalies about 75, farms 53. `generateLeague()` alone
keeps the old level, because the engines are calibrated on it. Existing saves keep the league they have.

| Fictional, rounds 3 to 7 | Before (clubs' own boards, as modelled then) | Now, 9 scouts | Now, 3 scouts | Now, 12 elite |
|---|---|---|---|---|
| Classes / seeds | 6 / 2 | 12 / 3 | 6 / 2 | 6 / 2 |
| AI clubs | 59% | 17% [16-18] | 18% [17-18] | 17% [17-18] |
| GM by stars | 88% | 42% [34-48] | 37% [36-39] | 34% [29-39] |
| GM by stars, skaters only | not measured | 27% [24-31] | 15% [13-18] | 19% |
| GM by board | 78% | 20% [14-25] | 14% [14-15] | 20% [20-21] |
| Public book | 21% | 3% [2-5] | 3% [2-3] | 1% [0-1] |
| Random | 33% | 9% [8-9] | 9% | 10% [8-12] |

Rounds 1 / 2 for the AI clubs: 76% / 40% fictional, 83% / 46% import.

Still open:

- **Goalies are the late bargain.** Eased 2026-12-23, see below.
- **Elite staffs buy little late.** Fixed 2026-12-23, see below.
- **In the import a small staff still reads stars as well late.** Three scouts (seeds 2029 / 77, three classes each): stars
  40% [38-43] against 37% for the twenty-man staff, but the board 14% [9-18] against 29%. The shared blind spot and the
  development spread now outweigh what extra viewings add to a single kid's stars.
- Drafting by the board late is barely better than an AI club in the fictional world (20% against 17%): with nine
  scouts most files are thin, and the board falls back on the public read.

## 2026-12-23: late goalies, and scouts who watch the class

**Why twelve elite scouts bought nothing late.** Scouts on the draft class (the default brief) took their kids in the order
the leagues and rosters are stored, out of a pool of about 4,400, four in five of whom will never be drafted. By June a
nine-man staff had never seen 59% of the public top 64 or 72% of ranks 129 to 224; twelve elite men had missed 44% and
51%. Whom they saw was chance. Now they work the public order from the top (`classOrder`, read once a week), each kid stays
with the same scout, and in the first 256 a kid whose file is as full as the men who saw him can make it gets another pair
of eyes before anybody looks further out. Each man's files fill at half the old pace (`CLASS_DILUTION_FLOOR`), so the
number and quality of the scouts decides how full they are by June.

**Why late picks by stars were goalies.** Goalies' ceilings sit about ten points over skaters' in the same class, while a
regular's job asks only three to seven more; the read ran 3 to 4 high on them; and the market's fade (0.86) let the good
ones fall. Now every room marks a teenage goalie down (`GOALIE_DOUBT`, 7 at 18, fading by the mid-twenties; the top of his
range stays), and the fade is 0.92, so clubs take two to three a round from the second round on.

Fictional league, seeds 2029 / 77, three classes each, the same report as above (before: small staff seed 2029 only):

| Rounds 3 to 7 | 9 scouts, before | now | 12 elite, before | now | 3 scouts, before | now |
|---|---|---|---|---|---|---|
| Ranks 129-224 never seen by June | 72% | 10% | 51% | 3% | 88% | 33% |
| AI clubs | 18% | 19% | 17% | 19% | 19% | 17% |
| GM by stars | 32% [25-39] | 36% [33-39] | 38% [34-42] | 39% [35-42] | 35% | 38% [24-52] |
| Goalies among those picks | 45% | 30% | 51% | 28% | 38% | 23% |
| GM by stars, skaters only | 19% [16-22] | 22% [17-27] | 20% | 29% [28-31] | 30% | 32% [18-45] |

Import, typical staff, seed 2029 only, three classes: goalies 64% to 20% of the late picks by stars, the same 35% become
regulars, AI clubs 17% both times.

Six classes is a small sample: one kid nobody else rates can be a third of a class's late picks, so differences under
about ten points are noise. The elite staff now leads the normal one. The three-man staff does not trail them
by stars: the shared blind spot is most of a read's miss, and no staff scouts that away.

## Re-run

```
# one run (~5 min a season at nice 15); budgets small | typical | maxed
SA_RUN=1 SA_SEED=2029 SA_BUDGET=typical SA_SEASONS=4 SA_TAG=after SA_OUT=<dir> \
  npx vitest run src/engine/career/scoutingAccuracy.harness.test.ts --no-file-parallelism
# the report over every class file in <dir> with that tag (the clubs' real boards; SA_AI=public is the pre-12-20 game)
SA_REPORT=1 SA_TAG=after SA_OUT=<dir> npx vitest run src/engine/career/scoutingAccuracy.harness.test.ts
```

Screens: `node scripts/dev/scouting-snap.mjs <userData> <outDir> f-draft` after building, with
saves from `snapSaves.harness.test.ts`.
