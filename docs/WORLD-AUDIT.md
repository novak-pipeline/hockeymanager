# WORLD AUDIT — the hockey world beyond the NHL

*2026-12-20, branch off improve-loop @ 1f54aa41. Owner-approved item: "Hockey world beyond the NHL (Europe, junior, college, Worlds, Olympics, player movement)." Feature freeze rules apply (docs/EXCELLENCE.md): deepen what exists, no disconnected systems.*

## How it was measured

A 3-season autopilot run on the real-roster mod (seed 2029, Florida, 2025-26 to 2027-28), with a new read-only observer:

```
AP_RUN=1 AP_SEASONS=3 AP_OUT=<scratch> AP_SAVE=<scratch>/save.json \
  npx vitest run src/engine/career/autopilot/run.harness.test.ts --no-file-parallelism
```

`src/engine/career/autopilot/worldCensus.ts` writes `world-census.txt` next to the other autopilot reports. On each opening night it records every NHL roster player's development pipeline (the last league he played in before the NHL that was not the NHL, AHL or ECHL), each season's NHL debuts by pipeline and age, who crossed between the NHL/AHL and the senior world leagues each summer (both directions), NCAA rosters by age and seasons in school, who left the NCAA and where to, and the national-team rosters of every tournament against the clubs still in the NHL playoffs. The real-world figures below are approximate, from sources I know rather than fresh pulls; each is named.

## What exists today (before this branch)

| Area | State | Where |
|---|---|---|
| Leagues simulated | 21 leagues quick-simmed daily: CHL (OHL, WHL, QMJHL), USHL, NTDP, NAHL, BCHL, NCAA, KHL, SHL, Liiga, NL, Extraliga, DEL, ECHL, MHL, J20, U20 SM-sarja, Czech and Slovak juniors, DNL. HockeyAllsvenskan is background only. Each league has its own scoring baseline, playoffs, champion, awards and records. | `worldSim.ts`, `worldSeason.ts` |
| Youth renewal | Every summer junior clubs take a nation-true 16–17-year-old intake; the draft classes hold the real nation mix. | `youthIntake.ts` |
| Junior to pro | Age-outs, NCAA recruiting (including CHL kids since the 2024 rule change), undrafted age-outs to AI farm clubs, Europeans to their home men's leagues. | `juniorPathways.ts` |
| Draft rights | Junior 2 years, college 4 years (to Aug 15), Europe 4 years; the camp's stance; lapse to the draft or the market; warnings to the GM. | `entryLevel.ts`, career rights block |
| World contracts | July 1 at world clubs: stubs roll over, pros re-up, a few good pros (58+, 22–33) test the NHL market (35%). The GM can sign a European under contract abroad in the spring. | `worldFreeAgency.ts` |
| NHL to Europe | Only after NHL free agency closes: the leftovers are swept to world clubs, strongest league first. | `worldFreeAgencySweep` |
| International | World Juniors (Dec 26 – Jan 5), Olympics (Feb, 17-day NHL pause in 2025-26, 2029-30), Nations Cup (2027-28, 10-day pause), U18 Worlds, Summer U18 Cup, and the World Championship (May 15–31) from clubs out of the playoffs, with declines, snubs, injuries, medals, scouting knowledge and draft stock. Told over the real window. | `international.ts`, `intlCalendar.ts`, `intlStages.ts`, `intlNews.ts` |

The international side is complete and close to the real pattern. The weak side is **player movement**: who crosses the ocean, who comes out of college, and whether the GM is ever part of it.

## Headline numbers, before

| Measure | Game (before) | Real pattern | Verdict |
|---|---|---|---|
| NHL opening rosters by pipeline (2025 imported / 2028 after 3 sims) | CHL 41 / 42%, NCAA 29 / 27%, Europe 29 / 29% | CHL ~40–45% (the CHL's own counts run near half), NCAA ~32–33% (College Hockey Inc.'s yearly NHL census, 2023-24 and 2024-25), Europe ~25% | In band, stable across three sims |
| Non-North-Americans by birth on NHL rosters | 31% → 35% | ~28–30% (QuantHockey nationality tables, 2024-25) | Slightly high, drifting up |
| Age at NHL debut by pipeline (2026, 2027 debuts) | CHL 21.4 / 21.2, NCAA 24.0 / 23.5, Europe 23.1 / 24.1 | CHL ~20–21, NCAA ~22–23, Europe ~22–24 | NCAA a year late |
| Undrafted college players signing pro deals per year | **2, 6, 1** | ~20–35 a spring (College Hockey Inc. tracks the NCAA free-agent signings each April) | **Broken** |
| NCAA rosters: share in their 4th season | 3–5% | ~23% (four classes) | Thin senior class |
| Can the GM sign an undrafted college free agent? | No. They stay in school until 24, then an AI farm is handed them in the summer. The GM's farm is never offered one. | Every club competes for them in late March and April | **Missing** |
| NHL men (any NHL games last season) to a senior world club per summer | 53, 17, 16 | ~30–50 (offseason transaction wires, PuckPedia/CapFriendly) | Low after year one |
| ...of them Europeans by birth | 18, 5, 3 | most of the ~30–50 | **Low** |
| Europeans with NHL/AHL games who are on a world club the next autumn (summer 2028) | 30 | ~30–50 | Low-ish |
| Does any European leave the NHL by choice? | No. Only leftovers nobody signed in July. | Yes, every summer, mostly late-20s and 30s depth players, Russians for KHL money | **Missing** |
| Where leftovers land | KHL 23/10/8 (mostly Canadian and American 30-somethings), ECHL 16/5/6 including NHL regulars (a 75-rated 82-game defenceman to the ECHL; J.T. Compher "heads overseas to the ECHL") | North American vets go to the DEL, NL, Liiga, SHL; the KHL takes few non-Russian imports; no NHL regular signs in the ECHL | **Wrong** |
| Senior world pros signing with NHL organisations per summer | 37, 16, 22 (4–6 on NHL rosters) | ~10–20 European free agents a year, most of them for NHL jobs | OK, could be stronger |
| World Championship rosters | 339–367 players, 47–53% NHL, 28–39 declines a year, nobody from a club still alive in the playoffs | Top nations near all-NHL, the field ~40–50% | In band |
| Olympics | 2025-26 played (12 nations, 59% NHL), NHL paused 17 days; Nations Cup 2027-28 | Milan 2026 with the NHL, ~2.5-week break | In band |
| World Juniors | 9–10 nations, 4–6% NHL players | A handful of NHL teens each year | In band |

## Gaps, ranked by what a one-club GM feels

1. **College free agency does not exist for the GM.** Real GMs fight over undrafted college seniors every spring; here the GM never sees one, and the league signs 1–6 a year. *Fixed (below).*
2. **His own Europeans never weigh an offer from home.** A 30-year-old Swede on an expiring deal tests July like a Canadian would; nobody ever goes home to captain Frölunda or take the KHL's money. No June call, no risk to manage. *Fixed (below).*
3. **Where the leftovers land is wrong**, and the wire says so: 35-year-old Canadians to the KHL, an NHL regular to the ECHL, "heads overseas to the ECHL". *Fixed (below).*
4. **NCAA four-year shape.** Programs hold kids by age (out at 24), not by eligibility, so there are few seniors. College free agency now takes the 23-year-olds and the four-year men out each spring, which helps; a full class-year model is left.
5. **Tournaments don't take players away from their clubs.** During the World Juniors a junior club keeps its stars; European leagues don't pause for the Olympics. Invisible to the GM beyond his prospects' stat lines. Left.
6. **Loan an NHL teenager to his World Juniors team** (a real GM decision, rare). Left.
7. **League strength (NHLe) is a constant table.** Left.

## Fixes

### 1. College free agency (`src/engine/world/collegeFreeAgency.ts`)

- The day the NCAA champion is crowned, every undrafted college player whose eligibility is done (four seasons, or a 23-year-old senior) and is worth a pro deal, plus juniors good enough to leave early, comes off his program and onto the free-agent market.
- The GM gets a mail with the best of them (school, age, position, the season's line) and the date AI clubs will start signing them (six days later). Talks open the same day for him: an agreed deal waits for July 1 like any spring deal.
- On that day each AI organisation with room signs the ones it is thinnest at, best first, two at most per club, 32 at most in all, on standard entry-level deals, assigned to the farm. A digest goes on the wire. If the GM was talking to a man who signs elsewhere, his agent says so.
- Whoever is left reaches the July 1 market. A man done with school is never placed back in the NCAA by the summer sweep.

### 2. Europeans going home (`src/engine/world/homeLeagues.ts`)

- On July 1, before the market opens, each European unrestricted free agent whose deal ran out rolls once (stable per player and year) to sign at home instead: likelier at 28–33 than at 25, less likely for an established top-nine player or a 60-game regular, likelier for a man who spent the year in the minors, and likelier for Russians (KHL money). The club is one of the four strongest in his nation's top league with room. Belarus, Kazakhstan and Latvia go to the KHL, Slovakia to the Extraliga, Norway and Denmark to the SHL, Austria to the DEL.
- **The lever:** on the first day of the re-signing window, the GM's own expiring Europeans who would take the offer get a call from their agent naming the club, the league and the term: sign him by June 30 or he goes. The warning is the decision (same roll), so re-signing keeps him and ignoring it loses him. If he goes, the GM is told.
- Around the league, the bigger names (20+ NHL games) make the wire.

### 3. Where leftovers land (`worldFreeAgencySweep`)

- A club signs a man it would dress (within 4 of its top-18 average).
- A 60-rated pro does not drop to a league weaker than the AHL (no ECHL, no junior loops).
- The KHL takes non-Russian imports only when they are clearly good enough.
- Abroad, the fitting leagues share the imports instead of the strongest taking all of them.
- The wire no longer says a man "heads overseas" to the ECHL.

## Headline numbers, after

Same seed, same 3-season run, final code (`ap-after3`; a repeat run gave identical numbers, so the changes are deterministic).

| Measure | Before | After | Real |
|---|---|---|---|
| NHL opening rosters, CHL / NCAA / Europe (2028) | 41.7 / 27.3 / 28.6% | 42.8 / 27.1 / 28.2% | ~42 / 32 / 25% |
| Undrafted college players to NHL organisations (springs 2026, 2027, 2028) | 2, 6, 1 | 5, 32, 22 | ~20–35 |
| NCAA leavers with 4 seasons in school, to NHL/AHL | 1–5 | 6, 11, 14 | most of the class |
| College free agents the GM is offered each spring | 0 | 6 named + the rest on the desk (22 in 2028) | every club calls |
| NHL men to senior world clubs per summer | 53, 17, 16 | 44, 16, 19 | ~30–50 |
| ...Europeans by birth | 18, 5, 3 | 17, 7, 6 | most |
| Europeans with NHL/AHL games on a world club the autumn after | 30 | 38 | ~30–50 |
| KHL destinations (mostly North American vets before) | 23, 10, 8 | 3, 1, 4 (Russians: Trenin to CSKA) | few imports |
| SHL flood after the first tuning pass | 26, 6, 16 | 5, 5, 4 | spread |
| NHL regulars (40+ GP) signing in the ECHL | yes (Samberg, Compher) | none | none |
| World Championship rosters | 47–53% NHL, no playoff-club players | unchanged | |
| Autopilot (3 seasons): critical / major | 0 / 0 | 0 / 0 | |

The census leaves two things for later: Europeans going home is still on the low side (the AI re-signs most of its own Europeans before July 1, so only a few reach the roll), and the NCAA has too few true seniors because programs still recruit and release by age.

### Sim-day time

`src/scratch` timing harness, one full season on the mod DB, base worktree (1f54aa41) and this branch run at the same time on the same machine: regular season 140.8 → 141.7 ms/day, playoffs 67.5 → 69.8 ms/day, offseason 285 → 264 ms/day (noise; the new work runs once a year). No measurable cost.

## As built: the fictional world has feeder leagues (2026-12-22)

A new fictional career now opens with nineteen leagues around the big one: three major junior loops, two US junior leagues, US college, a minor pro league, six European men's leagues and six European junior leagues. They run on the import's plumbing (`League.competitions`, `worldSim`, `worldSeason`, `youthIntake`, `juniorPathways`).

- `src/data/feederClubs.ts`: the leagues and clubs. Each names the real league whose rules it plays by (`key`); `canonicalLeagueKey` resolves its abbreviation to that key, so no engine rule is written twice.
- `src/data/fictionalWorld.ts`: `generateFictionalWorld()` builds them on top of `generateLeague()`, from its own seed stream. The worker's `newLeague` calls it. `generateLeague()` alone is still the light 32-club fixture most tests use, and the shape of an old save.
- What the import set up and the generated league did not: competitions and their clubs, the kids, nationalities for the pros, picks from the last drafts held on rights, and scouting departments (8 to 11 men, was 2 or 3).
- Every farm club opens with six more men, one a goalie. Picks now stay in junior for two or three years, and with twenty-man farms and two goalies a club could run out of goalies by the second fall.
- Two cross-checkers: the sharpest eyes open on the class's forwards and its defence. Men on one shared brief split the kids and never see the same one, so nobody could disagree.

Seeds 2029, 77 and 4242 on autopilot, opening night 2025 / 26 / 27 / 28 (range over the seeds):

| | Before | After |
|---|---|---|
| Under-20s on big clubs | 33–41 / 77–92 / 130–143 / 125–147 | 33–41 / 17–27 / 9–13 / 12–15 (import 5–8) |
| Mean overall | 55.6–55.8 / 58.5–58.8 / 60.3–60.7 / 62.7–62.9 | 55.6–55.8 / 59.0–59.6 / 61.2–61.8 / 63.6–64.1 |
| Mean age | 25.8–26 / 25.6–25.9 / 25.5–25.7 / 25.3–25.4 | 25.8–26 / 25.8–26.1 / 25.8–26 / 25.7–25.9 |
| AI clubs under the cap floor | 0 / 0–1 / 1–3 / 3–6 | 0 / 0–1 / 1–3 / 0–3 |
| Free agent class (summers) | 216–235 / 284–302 / 408–422 / 455–487 | 226–236 / 284–308 / 433–471 / 518–583 |
| Kids our scouts have a read on (20+), 20 October 2025 | 0 | 284–412, 120 of them seen by two scouts |

Time and size (seed 2029, two seasons): regular season 130 / 149 ms a day (32 clubs only: 73 / 89; import: 265 / 528), new-career generation 0.3 s (0.15; import 1.1), compressed save 2.7 MB new and 4.7 MB after two seasons (0.3 and 1.2; import 6.2 and 7.9).

**Closed the same day: late picks were too easy in the fictional world.** The big league was generated at 55 overall while its kids came from the import's talent curve, so ordinary kids cleared the bar. It now opens at the import's level (`BIG_LEAGUE_LEVEL`, `src/data/fictionalWorld.ts`). The first draft table printed here (99% for a GM drafting by stars, 63% in the import) also had the AI clubs drafting on the public book, which the game stopped doing on 2026-12-20. The right numbers, the cause and what is still open are in `docs/SCOUTING-ACCURACY.md`, "As built 2026-12-22".

What the level change moved (seeds 2029, 77, 4242 on autopilot; range over the seeds; a figure per year is opening night 2025 / 26 / 27 / 28):

| | Before | Now | Import (seed 2029) |
|---|---|---|---|
| Mean overall | 55.6-55.8 / 59.0-59.6 / 61.2-61.8 / 63.6-64.1 | 71.4-71.8 / 72.5-72.7 / 72.5-72.9 / 72.3-72.7 | 71.6 / 71.3 / 71.2 / 71.7 |
| Mean age | 25.8-26 all four years | 28.2-28.3 / 28.1-28.2 / 28.3-28.4 / 28.4-28.6 | 28.7 / 28.1 / 28 / 27.8 |
| Under-20s on big clubs | 33-41 / 17-27 / 9-13 / 12-15 | 13-14 / 1-6 / 3-7 / 5-10 | 5 / 7 / 8 / 7 |
| AI clubs under the cap floor | 0 / 0-1 / 1-3 / 0-3 | 0 all four years | 0 |
| Median cap used by AI clubs | 89-90% / 84-89% / 78-83% / 81-84% | 89% / 84-87% / 89-93% / 97% | 93 / 86 / 92 / 91% |
| Free agent class (summers) | 226-236 / 284-308 / 433-471 / 518-583 | 204-225 / 251-290 / 341-359 / 373-382 | 520 / 521 / 696 / 589 |
| Men 70+ in the free agent class | 0 / 0-3 / 1-2 / 4 | 19-28 / 25-31 / 26-36 / 25-30 | 13 / 14 / 21 / 14 |
| AI to AI trades a year | 47-94 | 101-175 | 72-102 |
| Goals per team per game | 3.03-3.14 | 2.87-3.00 | 3.18-3.34 |
| Scoring leader, points | 96-118 | 86-104 | 104-107 |
| Spread of club points (SD) | 11.9-18.4 | 16.4-21.9 | 17.9-21.1 |
| Top salary, year one | $17.2M | $12.0-13.5M | $18.0M |
| Median salary, year one | $2.2-2.4M | $3.3-3.4M | $4.0M |
| Men under $1M, year one | 187-191 | 24-27 | 105 |


**Trade volume, 2026-12-23** (`leagueTrades.harness.test.ts`, seeds 2029 and 77, two years each). Year one ran 157 and 183 trades with 38 and 50 on deadline day: 28-37 men in the league held a no-trade clause where the import has about 280, so nearly every veteran could be moved. Veterans now hold clauses at the import's shares by age and pay (`CLAUSE_SHARE`, about 240 men), and deadline day stops a quarter over its drawn target (`dayRoom`). Now: 118 / 132 in year one, 116 / 105 in year two (target 70-130), 20-26 on deadline day (target 15-35); the import made 103 and 19 before the ceiling. The deadline harness had been measuring the bare calibration league, not the world players get; it now builds the real one, so its earlier "fictional" figures do not compare.

**Scoring, 2026-12-23** (quick sim, the whole opening schedule). The fictional league scored 2.84-2.88 goals a team-game on seeds 2029 / 77 / 4242 where the import scores 3.21-3.24. Goalies and special teams were not it (power-play goals .55-.59 in both; the number ones stand no further over the game's level than the import's). The men were built flat: as good at everything as they were overall. So defencemen shot like forwards (scoring 71, import 60), everyone skated and handled like a scorer (73, import 66-67), and the level a shot is read against rose with them: forwards' finishing stood 1.15 times over it, the import's 1.27. `BIG_LEAGUE_LEVEL` now has a `shape` (forwards shoot and pass better than they skate and check, defencemen shoot worse and defend better); the bare calibration league has none. Now 3.04-3.16 over six seeds, and 3.07 / 3.20 / 3.11 and 3.14 / 3.09 / 3.20 over three autopilot years (seeds 2029 and 77). Mean overall stays 71.9-72.5. Late picks hold: AI clubs 18% [17-19] and a GM by stars 39% [37-41] from rounds 3 to 7 (6 classes, 2 seeds; 17% and 42% before). Gate: `src/data/fictionalScoring.test.ts`. Existing saves keep the league they have.
