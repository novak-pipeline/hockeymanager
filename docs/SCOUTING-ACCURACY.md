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

## Re-run

```
# one run (~5 min a season at nice 15); budgets small | typical | maxed
SA_RUN=1 SA_SEED=2029 SA_BUDGET=typical SA_SEASONS=4 SA_TAG=after SA_OUT=<dir> \
  npx vitest run src/engine/career/scoutingAccuracy.harness.test.ts --no-file-parallelism
# the report over every class file in <dir> with that tag (SA_AI=own models the AI clubs' reads)
SA_REPORT=1 SA_TAG=after SA_AI=own SA_OUT=<dir> npx vitest run src/engine/career/scoutingAccuracy.harness.test.ts
```

Screens: `node scripts/dev/scouting-snap.mjs <userData> <outDir> f-draft` after building, with
saves from `snapSaves.harness.test.ts`.
