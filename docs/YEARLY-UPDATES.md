# Yearly updates: one game, kept current for free

Owner-approved item (2026-12-20): "Yearly free content update plan." This is the plan, grounded in what the code
does today, plus the two small pieces of tooling built with it. Written 2026-12-20 on branch `improve-loop` work.

**The headline.** Dynasty Hockey Manager is bought once and gets a free **Season Update** every year, shipped in
the first week of September, after the real draft and free agency and before training camps. Each update brings
the new season's rules (cap, contract limits, season length), an engine re-calibrated against the season that
just ended, new writing, and fixes. A career started on an older build keeps playing: the save carries its whole
league, and an update never rewrites a running career's rosters, contracts or cap. Real rosters stay with the
community through the Workshop.

The competition does it differently. Franchise Hockey Manager (OOTP) sells a new edition every year (FHM 13 came out
on 2026-11-12). Eastside Hockey Manager is abandoned. Hockey Legacy Manager also updates every year. Our line for the
store page: *buy it once; every season is a free update, and your save carries on.*

---

## 1. What a yearly update contains

### 1a. What we ship

| Part | What it is in the code today | What the update does |
|---|---|---|
| **The fictional league, rolled forward** | There is no shipped database file. `generateLeague` (`src/data/generate.ts`) builds the fictional league from a seed when a career starts. It opens in `LEAGUE_RULES.startYear` (2025, so the 2025-26 season) at `LEAGUE_RULES.salaryCap` ($95.5M). Draft classes are generated each summer in-career (`src/engine/league/offseason.ts`), so a running career always gets a new class. | Move the opening season forward one year (`startYear`, `edition`). If Max agrees (§6), let the fictional cap follow the real one; that needs the generator's salary curve tied to the cap first (§4, item 3). Check that the generated draft class still looks like the last real draft (age, position and nation mix), measurement only. |
| **Rules and CBA changes, as data** | **Built today:** `src/data/leagueRules.ts` holds the rules edition: the opening season, the fictional cap, cap growth (4.5%), the floor ratio (73.9%), the league minimum, entry-level and two-way figures, the hard roster limit (26) and the trade AI's soft limit (23). The engine reads these values. Each rule is marked with when a change reaches a running career (see §3). Still constants in code: contract terms (`MAX_TERM_RESIGN` 8 / `MAX_TERM_UFA` 7 in `career.ts`), the max contract (20% of the cap, `economy.ts`), the ELC bonus limit, and the 82-game schedule shape in the generator. | Edit the edition. Move the remaining CBA numbers into it first (§4, item 1). The 2025 CBA extension changes several of them; as reported, it brings an 84-game season and shorter maximum terms from 2026-27, and fixed caps of $104.0M (2026-27) and $113.5M (2027-28). Check those against the published CBA text before encoding them. |
| **Engine calibration, refreshed** | `src/calibrate/targets.json` comes from 60 games of 2023-24 play-by-play (`importNhl.ts`, raw cache git-ignored). `matchTargets.json` and the realism scorecard (`npm run scorecard`) hold the match bands; `NHL_STANDINGS_TARGETS` (`src/calibrate/index.ts`) holds the standings bands. The aging curves in `K:\nhl-data` cover 2005-06 to 2024-25, outside the repo, used for measurement only. | Add the season that just ended: re-derive targets, extend the aging table one season, append the standings season, re-run the scorecard and the 10-season autopilot, and tune only where a band is missed. Ship the maths, never the data (DATA-SOURCES.md). MoneyPuck stays off limits. |
| **New writing** | Player-facing prose lives in variant pools (`*Pools.ts`, `*Words.ts`, `inboxBeats.ts`, `beatPools.ts` and others). It is measured by the prose audit (`src/engine/story/proseAudit.harness.test.ts`) and written to the `game-writing` skill. Localization (`docs/LOCALIZATION.md`) is running now. | Deepen the pools the prose audit shows as most repeated. Add new decision events toward the 50 target (RELEASE-PLAN 2b #3). Every new line goes through the localization flow, so a translated build never shows English holes. |
| **Fixes and depth** | `docs/EXCELLENCE.md` is the post-1.0 queue (RELEASE-PLAN §1). | Whatever the year's bug reports and the gap list bring. A Season Update is also the natural slot for one larger depth item (RELEASE-PLAN 2c). |

### 1b. What stays with modders, never shipped by us

- **Real rosters, names, logos and faces.** NHL/NHLPA marks (DATA-SOURCES.md, Need 2). The real-roster database
  goes through the Workshop as a `database` mod (`docs/WORKSHOP.md`). We never ship it, not even "for convenience".
- **The real-roster refresh scripts** (`scripts/dev/mod-refresh/`) stay dev-only and out of the build (M1).
  What we do ship for modders each year: the rules edition's numbers, the schema notes in MODDING.md, and the
  example mods (`examples/mod-examples/`) updated to the new rules.
- **Era databases** carry their own `rules.salaryCap` (ModRules). Other era rules are not modelled yet (WORKSHOP §6).

**Found while planning: the real-roster mod opens in the wrong season.** `loadModDatabase` defaults `startYear` to
2025 and the worker passes none. `meta.season` is a display label only. So the dev mod labelled 2026-27 opens
its career in 2025. Any Workshop roster for a new season would hit the same thing. The fix is to read the season
from the mod (a `rules.startYear`, or parse `meta.season`). It needs Max's check, because the dev mod's ages were
written to EHM's calendar-year rule against 2025 (MOD-DB-2026-UPDATE.md, note 1). See §4, item 2.

**Fixed 2026-12-20 (§4, item 2).** A mod now opens in its own season: `rules.startYear` if it sets one, else the
first year of `meta.season` ("2026-27", "2026-2027" or "2026/27"), else the shipped edition's `startYear`
(`modStartYear`, `modCareerStartYear` in `src/data/modSchema.ts`). The worker loads a mod at that year. A **summer
takeover** loads it one year earlier, because the summer leads into the season after the career's year
(`Career.startAtOffseason`): the GM arrives the day after the draft the database reflects (June 2026) and then plays
2026-27. That is what the takeover already did, so it is unchanged; only the in-season start moved, from 2025-26 to
2026-27. A mod that names no season loads at the edition year both ways, exactly as before.

**What the ages say (checked on the local dev mod, read only, never committed).** The loader copies `age` verbatim
and the engine stores no birth date; a player's age goes up by one at the awards stage each summer
(`developPlayers`, `offseason.ts`). The dev mod's ages follow EHM's calendar-year rule for **2026**: all 9,990
players' ages equal 2026 minus the birth year in their `faceId` (none match 2025). So the ages are "as of" the
2026-27 season, the season the label names. Opening in 2026 puts them right; opening in 2025 had made every player a
year too old for the season being played, and put 172 players drafted in June 2026 on rosters before their draft.
Moving the year does not age anyone: the same seed gives the same men at the same ages in either year
(`src/data/modSeason.test.ts`). A summer takeover never ran the awards stage, so it keeps the mod's ages into
2026-27 too. Still open: the dev mod's career history stops at 2024-25 (the 2025-26 season is missing, see the
memory note on the deferred re-pull), so a 2026-27 career sees a one-season gap in history. Modders should write ages
for the season their database names (`ModPlayer.age` is "age at season start"); MODDING.md should say so with the
`rules.startYear` field in the July 1 modder notes.

---

## 2. The yearly calendar

The real NHL year, roughly (confirm the exact dates each year):

| When | Real NHL | What the update needs from it |
|---|---|---|
| early March | Trade deadline | none |
| mid-April | Regular season ends | **Calibration window opens**: the full regular season is in the books. |
| April to mid-June | Playoffs; Cup final | Playoff rates for the playoff feel (`playoffFeel.ts`), measurement only |
| late June | Entry draft; next season's cap confirmed (the 2025 CBA fixes it for 2026-27 and 2027-28) | **Rules edition final**: cap, any CBA dates. Draft-class sanity check against the real class. |
| July 1 | Free agency opens | **Modders start** on post-FA rosters. Our modder notes (new rules, schema changes) must be out by now. |
| mid-September | Training camps | **Update is out before this.** Players start a new save at camp. |
| early October | Opening night | First hotfix window closes. |
| November | FHM's new paid edition (FHM 13: 2026-11-12) | We have been out for two months with a free update. |

Our year, working back from a first-week-of-September ship:

| Due | Step | Who |
|---|---|---|
| April 20 | Calibration refresh run on the finished season (§4, item 6); report of what moved | chat |
| May 31 | Engine tuning done against the new targets; 10-season autopilot green on the fictional league | chat |
| June 30 | Rules edition final (after the draft and the cap announcement); new careers open in the new season | chat |
| July 1 | Modder notes posted on the Workshop page: rule changes, schema changes, the `startYear` field | Max posts, chat drafts |
| August 1 | **Update content lock**: writing, rules and tuning frozen; only fixes after this | chat |
| August 10 | Release candidate: every release test in §3, a fixture captured, the Steam `beta` branch opened to opt-in players | chat + Max |
| ~September 1-8 | **Season Update ships**, with patch notes and a Steam event (§5) | Max presses the button |
| +2 weeks | Hotfix from the beta and launch reports | chat |

The first one: 1.0 ships around 2027-04-15 (RELEASE-PLAN). The 1.0.1 hotfix comes a week later. The first Season
Update is **September 2027** (rules edition 2027-28). That is a short first cycle, so the tooling in §4 (items 1-5)
should land in May-June 2027, between 1.0.1 and content lock.

Size: once the tooling exists, a Season Update is about **6-9 sessions** (calibration 2, rules and roll-forward 1,
writing 2-3, release and notes 1-2, hotfix 1). The first one is about **12-15**, with the tooling included.

---

## 3. Save compatibility

### How a career started on last year's build keeps working (today's code)

- **A save holds its whole world.** `CareerSnapshot.leagueData` (`src/engine/career/serialize.ts`) carries every
  team, player, contract and the league itself. A career never reads the shipped league again. So rolling the
  fictional league forward cannot touch a running career.
- **Each club's cap is in its finances.** It is set when the career is built and grows by `capGrowth` at every
  rollover (`career.ts`, cap escalation). Prices are quoted in base-year dollars times the career's own wage index
  (`league.economy.baseCap`, `economy.ts`). A new edition's cap only reaches new careers.
- **One envelope version.** `validateSnapshot` accepts `version: 1` only. Everything since June 2026 has been
  **additive**: new optional fields, defaults when absent. Changed behaviour uses **rule flags**: a save written
  under a new rule carries a flag (`gmSignsRule`, `worldMarketRule`, `juniorCampRule`, `scoutSupplyRule`). If the
  flag is missing, `Career.fromSnapshot` migrates the old save once, and when it matters it leaves one inbox note
  saying what changed (`migrateToGmSigns`). Repairs that are safe to repeat (`reconcileOrphans`,
  `reconcileUsedPicks`) run on every load.
- **Saves from older builds are tested.** `src/main/saveRecovery.test.ts` loads real saves exported at past commits
  (2026-06-19, 07-20, 10-04, 12-13 and, from today, a summer save at 2026-12-20). It plays each one for a week and
  saves it again. Saves are gzip, written atomically, with rotating autosaves and damaged-save recovery (STEAM-DECK.md).
- **Mods in a save.** Every save records the mods it was built with. On load the game asks before opening it with
  different mods. Rosters live in the save, so a missing database mod only changes faces, logos and colours (WORKSHOP §1).

### What an update may change in a running career

| May change (with a patch note) | May not change |
|---|---|
| Engine tuning: games simmed after the update play by the new numbers | Rosters, players, ratings, contracts or caps already in the save |
| Rules marked `onLoad` in `RULE_TIMING` (floor ratio, entry-level, two-way, roster limits), from the next day | Rules marked `newCareers` (opening season, opening cap): those are new careers only |
| Rules marked `nextRollover` (cap growth, the real-cap track `realCaps`, the minimum and terms by season), from next summer | Past stats, history, awards, the chronicle |
| New writing; UI; fixes | Ids (player, team, pick) or the meaning of a stored field |
| New optional systems that start empty or off in an old save | Dropping or renaming a snapshot field; changing the envelope to `version: 2` without a migration chain in `validateSnapshot` |
| A rule-flag migration with one inbox note saying what changed | A migration that runs silently and changes a GM decision |

**Big CBA changes in a running career.** Examples: the 84-game season, or shorter maximum terms. Default: new
careers only. **Exception, decided 2026-12-20: the 84-game season** reaches every career at its next rollover (see
"Built 2026-12-21" below): the season a save is in finishes on its own schedule. A Settings choice, "Adopt the new league rules at the next rollover", can come later (decision for
Max, §6). It would be a `nextRollover` switch that the save records.

### Tests that must pass before each release

Built today:
1. `src/main/saveRecovery.test.ts`: every old-save fixture lists, loads, plays a week and saves again. It now
   handles an offseason save too: there it checks the summer stage and its day moved, because the in-season day
   doesn't move in summer.
2. `src/main/saveUpdate.test.ts` (new): every old-save fixture keeps its clubs, season, day, phase, user club,
   every club's salary ceiling and its wage-index base after loading on this build.
3. `src/data/leagueRules.test.ts` (new): the shipped edition is pinned, so moving a rule is a visible, intended
   diff. It also checks that the engine reads the edition, that every rule has a timing, and that the validator
   passes.
4. **Capture a fixture at each release** (new): from the release commit, with a clean tree, run
   `SAVE_FIXTURE=1 npx vitest run src/main/saveFixture.capture.test.ts --no-file-parallelism`
   (add `SAVE_FIXTURE_AT=offseason` for a summer save) and commit the file. From then on, every later build must load it.

Already there, run at each release:
5. `src/engine/career/savePortable.test.ts`: saves hold no absolute path (Steam Cloud, Deck).
6. The autopilot, 10 seasons, on the fictional league and the dev mod (`npm run autopilot`, `AP_SEASONS=10`):
   0 critical.
7. `npm run scorecard` and `src/calibrate/sequences.test.ts`: match realism inside the bands.
8. The prose audit: no verbatim repeat in a season on the most-seen triggers.
9. The M1 grep of the packaged build for real club and player names = 0.
10. `MODCHECK=1` mod verify (dev only) and the example mods' `gameVersion` ranges still match the new version.

Built 2026-12-20: `src/main/saveRollover.test.ts` carries the summer fixture across the rollover into the next
season under this build (item 5); `SAVE_ROLLOVER_ALL=1` adds the mid-season fixtures (a whole season simmed first).
Note: since item 3, a running fictional career's ceiling follows the real figures at its next rollover (the June
2026 summer fixture opens 2026-27 at $104.0M, not $92.0M). That is Max's decision (§6, 3) and a `nextRollover`
rule; the patch notes must say it.

---

## 4. Tooling still to build, ranked

Effort is in focused sessions (s). Items 1-5 should land before the first Season Update (May-June 2027).

| # | Tool | Why | s |
|---|---|---|---|
| 1 | **Rules edition, part 2**: move contract terms (8/7), the max-contract share (20%), the ELC bonus limit, games per season and the key calendar dates (deadline, draft, July 1) into `leagueRules.ts`, each with its timing. Then the 2025 CBA values can go in as one edit | The yearly rule change becomes one reviewed file, not a hunt through `career.ts` | 1 |
| 2 | **A mod's own opening season**: `ModRules.startYear` (or parse `meta.season`) and pass it to `loadModDatabase` | A 2026-27 roster opens in 2025 today. Every Workshop roster needs this | 0.5 (+ Max checks the age convention) |
| 3 | **Fictional salaries tied to the cap**: the generator prices its contracts as a share of `LEAGUE_RULES.salaryCap`, not in fixed 2025 dollars. Plus a test that a league opened at a new `startYear` and cap fills 78-99% of it (the #176 band) | Without it, raising the fictional cap leaves every club under the floor | 1 (+ one autopilot run) |
| 4 | **Version stamp**: each save records the game version and rules edition it was started on and last saved with (additive). The game shows its version, and the Load screen shows "Started on 2026-27 rules" | Patch notes, bug reports and the "new rules are for new careers" message all need it | 1 |
| 5 | **Old save across a rollover** (gated harness, like the autopilot): load each fixture, sim to the next season's 10th day under this build, check the cap grew by the edition's growth, the draft ran, and there are no orphans | The riskiest moment for an old save is the first summer after an update | 0.5-1 |
| 6 | **Calibration refresh script**: one command re-runs `importNhl.ts` for the finished season (a sample, raw cache outside the repo), rebuilds match targets, appends the season to the standings bands and the aging table in `K:\nhl-data`, and prints old-vs-new per target. Then the scorecard | The yearly refresh becomes a report, not an investigation. It respects the no-bulk NHL API rule (Max's OK for anything beyond a sample) | 1.5-2 |
| 7 | **Release check**: `npm run release:check` runs the §3 list in order (gated harnesses included) and writes one report | The update checklist can't be skipped by accident | 0.5 |
| 8 | **Patch-notes draft**: collects player-facing commit subjects since the last tag, plus the `leagueRules` diff with each rule's timing, into a draft. It is edited by hand to the `game-writing` skill | Notes that are true to the code, cheaply | 1 |
| 9 | **"What's new" on first launch after an update**: reads a bundled notes file; goes through localization | Players who don't read Steam news still see it | 1 |
| 10 | **Draft-class sanity check** against the last real draft: age, position and nation mix, from the api-web draft endpoint, measurement only | The fictional class keeps looking like a real one | 1 |

Not needed, because it already exists: a roll-forward script for a fictional database file. There is no such file;
the league is generated, so rolling forward means editing the rules edition (item 1) plus item 3.

---

## 5. Announcing each update, and bringing players back

**Patch notes in the game's voice.** Write them like the league office's memo and the beat writer's notebook, true
to the code (`game-writing` skill: specific, no AI tells). Rule changes say when they reach a running career, in
plain words: "New careers open in 2027-28 under a $113.5M ceiling. Careers already running keep their own cap; it
grows 4.5% each summer as before." Fixes are listed plainly, as fixes.

**Steam.** Post each Season Update as a Steam *Major Update* event. Events show to owners in their library and to
wishlisters. The store page carries the promise in one line ("Free season updates. Buy once; your save carries
on.") and a short "Latest update" section. Open a `beta` branch for two weeks before each update (Max sets it up in
Steamworks), so the most engaged players find save problems before everyone else does.

**The Workshop.** On July 1, a pinned note for modders: what changed in the rules and schema, and the `startYear`
field. On update day, the example mods updated and a "season template" mod (fictional, a valid empty database with
the new rules) that modders copy. A roster made for the new season should load the day the update ships.

**Short-form video** (lessons from the Hamster Hunter story, `K:\GameDev-Knowledge\Inbox`):
- **Fix before traffic.** That developer's refunds fell from about 29% to about 9% after a proper update. Every
  Season Update is a reason to send traffic, so it ships only after the release check (§4, item 7) and the beta.
- **Volume over virality.** The update gives two weeks of daily clips straight from the game: the new draft class's
  best kid, a deadline-day rush under the new cap, a Game 7 overtime winner, "my 2027 save, three seasons in".
  End each clip with a question ("Would you make this trade?"), because hockey GM talk invites comments.
- **Measure revenue per thousand views** around each update, so the next year's effort goes where it converts.
- **A quiet game can be revived.** Each September is a fresh start for the store page, not just for current owners.

**Why players come back:** their save carries on, the new season's rules arrive in the world they built, the
community's real rosters drop in through the Workshop, and the whole thing costs them nothing. That is the answer
to a paid yearly edition.

---

## 6. Risks, and what Max must decide

### Decisions for Max

1. **Price stays one-time ($19.99) with free yearly updates?** Recommended: yes. It fits your motive (reach and
   reviews over revenue) and is the clearest difference from FHM's paid edition.
2. **A paid expansion, ever?** Recommended: none in the first year. If ever, only a large new mode, such as the
   parked "World Mode" (promotion and relegation, transfer fees). Never the season update, the rules or the
   calibration. Decide after year one, on the reviews.
3. **Should the fictional cap follow the real one** ($104.0M in 2026-27, $113.5M in 2027-28), or stay its own $88M
   world? Recommended: follow it, so numbers in the game match the ones players read about. It needs tool 3 first.
   **Decided 2026-12-20: follow it.** Built (§4, item 3, below).
4. **Do big CBA changes reach running careers?** Recommended: new careers only by default, with an opt-in "adopt at
   next rollover" switch later.
5. **The 84-game season.** Adopt it in 1.0 or in the first Season Update? Recommended: the first Season Update,
   together with a calibration refresh, because season length moves points, records and stat lines.
   **Decided 2026-12-20: in 1.0, from 2026-27.** Built 2026-12-21 (below).
6. **The public promise.** Recommended wording: "free season updates", with no count of years. Then a missed year
   is a late update, not a broken promise.
7. **NHL API use each year.** The calibration refresh stays a sample under the no-bulk rule. Anything larger, and
   the deferred 2025-26 history re-pull for the dev mod, needs your OK each time.
8. **Steam `beta` branch and Major Update events**: your Steamworks steps.
9. **The mod season fix** (tool 2): check that opening the 2026-27 dev mod in 2026 fits how its ages were written.

### Risks

- **Budget.** At 6-9 sessions a year, the update competes with the post-1.0 queue. If a year runs short, cut the
  writing first and keep rules and calibration.
- **Breaking a save.** This is the worst outcome for reviews. The fixtures, the rollover harness (tool 5) and the
  beta branch are the guard. Never bump the snapshot envelope without a migration chain.
- **Real names leaking into an update.** Re-run the M1 grep on every release build. Mod-refresh scripts and mod data
  never go in the build.
- **Calibration drift.** A new season's numbers can pull one band and push another. Tune only to the bands, never
  widen one (LEVER-AUDIT rule), and keep the old season in the band where it still fits.
- **Modders fall behind.** They need the rules and schema by July 1, and tool 2. Otherwise new-season rosters
  open wrong on update day.
- **Version ranges.** Mods declare `gameVersion` like `>=1.0.0 <2.0.0`. Season Updates should be minor versions
  (1.1, 1.2, …), and the major version moves only for a change that breaks mods.
- **Player expectations.** Some will expect real rosters in the box. The store page and the first-launch screen
  should point them to the Workshop.

---

## 7. Built today

- `src/data/leagueRules.ts` + `src/data/leagueRules.test.ts`: the rules edition as data, read by
  `generate.ts`, `contracts.ts` and `trades.ts`, with no value changed. Each rule has its timing. The validator
  names each bad field.
- `src/main/saveFixture.capture.test.ts`: the per-release fixture capture (mid-season or summer; dry run with
  `SAVE_FIXTURE_OUT`). It never overwrites a fixture.
- `src/main/__fixtures__/old-saves/2026-12-20-5b650237-offseason.json.gz`: the first summer fixture.
  `saveRecovery.test.ts` now plays an offseason save on.
- `src/main/saveUpdate.test.ts`: an old save keeps its league, season and every ceiling on this build.

### Built 2026-12-20 (second pass)

- **Rules edition part 2 (item 1).** `leagueRules.ts` now also holds the contract terms (`maxTermOwnClub` 8,
  `maxTermFreeAgent` 7), the max-contract share (`maxContractShare` 0.2), the season length (`gamesPerSeason` 82,
  for the full 32-club shape; the weighted schedule drops division meetings to reach it) and the key dates
  (`seasonOpens` 10-01, `draftDay` 06-20, `freeAgencyOpens` 07-01, `campOpens` 09-15, `tradeDeadlineShare` 0.75).
  The engine reads them; no value changed. `leagueRules.override.test.ts` swaps in an edited edition (7/6 terms,
  10% max, 84 games, moved dates, a half-way deadline) and checks each change lands. The ELC bonus limit is still a
  constant. Not yet following a moved July 1: the arbitration inbox lines still say "July 6".
- **A mod's own season (item 2).** See §1b.
- **Version stamp (item 4).** Each save carries `startedOn` (the game version and rules edition the career was
  started on, never rewritten) and `savedWith` (the build that wrote the file), from `src/data/buildStamp.ts`
  (package.json's version, `LEAGUE_RULES.edition`). The save card reads "Started on 2025-26 rules (v0.0.1)". A save
  from before stamps loads; its start stays unknown (no card line) and it is stamped `savedWith` when saved again.
  `src/main/saveStamp.test.ts`.
- **Old save across a rollover (item 5).** `src/main/saveRollover.test.ts`, in the normal suite (about 10 s): the
  June 2026 summer fixture is played by the autopilot through the summer and ten days into 2026-27. It checks 0
  critical issues, the season label and schedule moved on a year, each club's ceiling took exactly this edition's
  rollover, every club ices 18-26 players with two goalies under 110% of its ceiling and above half of it, no player
  on two clubs, no retired man rostered, and it saves again. `SAVE_ROLLOVER_ALL=1` runs the four mid-season fixtures
  too (all five pass, about 2 minutes). The June 2026 fixture predates the #176 payroll fix: its clubs open at 19-56%
  of the cap (one at 118%), so for such a save the floor check is relative (no worse than 70% of the share it was
  saved with). The summer rollover improves it (29-81% of $104.0M afterwards).
- **The fictional cap follows the real one (item 3).** `realCaps` in the rules edition holds the real ceilings by
  season: **2026-27 $104.0M and 2027-28 $113.5M, as reported for the 2025 CBA extension. These must be checked
  against the published CBA text before release.** A new career opens at its season's figure (`editionCapFor`):
  $88M if it opens in 2025-26, as today; $104.0M in 2026-27. At each rollover a career on the edition's track (its
  ceiling equals the edition's for the season just ended: the fictional league, or a mod opened at the real cap)
  takes the next real figure (`rolloverCap`); unlisted seasons and mods with their own cap grow 4.5% as before.
  The generator prices salaries as shares of the ceiling (its curve and minimum are written against $88M,
  `SALARY_SCALE_BASE_CAP`), and a league opened above $88M starts with the wage index that ceiling implies, so
  the minimum, entry-level and two-way figures scale too. Year one ($88M, 2025-26) is byte-identical.

  Measured (4 seeds, every club, opening night): payroll 81-99% of the cap, mean 88.5-89.9%, top three earners
  ~40% of the payroll, at both $88M (2025-26) and $104.0M (2026-27); the shares match to 0.1 point
  (`generate.test.ts` pins it). Autopilot, seed 2029, two seasons from each start, 0 critical:

  | Opening night of | Before (4.5% a year) | After (real figures) |
  |---|---|---|
  | 2025-26 career, 2025-26 | $88.0M, 83-98%, mean 89.8% | same |
  | 2025-26 career, 2026-27 | $92.0M, 74-97%, mean 87.5% | $104.0M, 74-86%, mean 78.9% |
  | 2025-26 career, 2027-28 | $96.1M, 69-98%, mean 85.1% (one club under 70%) | $113.5M, 72-89%, mean 77.9% |
  | 2026-27 career, 2027-28 | | $113.5M, 74-95%, mean 84.6% |
  | 2026-27 career, 2028-29 | | $118.6M, 72-99%, mean 83.4% |

  No club over the cap and none under 70% after the change. **But the big jump leaves payrolls low for a year:**
  the engine raises every ceiling at the rollover, after the summer market, so clubs spend the 2026 summer against
  $88M and then open 2026-27 at 79% of $104M. Real clubs know the new cap on July 1. Recommended next step (Max's
  call, it changes the timing for every career): raise the ceiling to next season's figure when free agency opens,
  not at the rollover.

### Built 2026-12-21: the 84-game season (WORK-QUEUE 0c)

- **Season length is data by season.** `leagueRules.ts` keeps `gamesPerSeason` 82 for 2025-26 and adds
  `seasonLengths` `{ 2026: 84 }` (timing `nextRollover`); `gamesForSeason(year)` reads it. The 2025 CBA extension as
  reported: 84 games from 2026-27 with a shorter preseason. Check against the published text before release.
- **The 84-game schedule.** `buildWeightedSchedule` builds each season at its own length: 4 meetings with each of 7
  division rivals (28), 3 with each of 8 same-conference clubs (24), 2 with each of 16 other-conference clubs (32);
  42 home and 42 away for every club. The season spreads over `seasonDaysFor(84)` = 188 days (184 at 82), so nights
  per week and back-to-backs hold (mean 7.8 per club vs 7.7, max 11 both, never three nights running). Opening night
  stays October 1, the last match day moves from April 2 to April 6, and the trade deadline (three quarters
  through) from day 138 to 141. No Olympic break falls in 2026-27; a senior event still opens its gap on the same day.
- **Running careers.** The season a save is in keeps its schedule (82 finishes as 82); the next schedule is built
  at the new length at the rollover (`Career.upcomingSchedule`). `saveRollover.test.ts` checks the June 2026 fixture
  opens 2026-27 on 84 (42/42); `saveUpdate.test.ts` checks every old save keeps its schedule on load.
- **Mods.** `rules.gamesPerSeason` in a database (40 to 100) is kept in `League.gamesPerSeason` and used for every
  season; a mod that sets none follows the edition (a 2026-27 roster mod plays 84).
- **Totals and paces use the real length; per-82 rates stay per 82.** `src/engine/league/seasonLength.ts` holds the
  season being played (the Career installs it with each schedule). Paces and projections read it: the playoff-line
  pace, feed breakout and goal-race paces, staff reports' "outproducing" line, scouts' "on pace for", story arcs'
  "on pace for N points", opening night's "night one of 84". Rates that are a convention stay per 82 (`PER_82`):
  production value points/82, NHLe/82, PIM/82 for club grit, draft-grade games/82, the lever audit's standings
  points/82, calibration bands (per game and points %, unaffected).
  AI club postures read the playoff-line gap over the real season for their prose ("on pace to miss by 6") and per
  82 against their tuned thresholds (`TableRead.seasonGames`), so no GM turns seller because the season got longer.
- **Season-sanity harness.** Reads each season's length from its schedule (standings) and the rules (GP ceiling),
  never a widened bound. Its second season now runs 188 days and the user club's GM was dismissed in one run; the
  harness takes the sure vacancy, as the GM Career screen does, and asserts the calendar reaches the second season.
- **Fixed on the way.** Story arcs computed "on pace for" over the number of match DAYS (~180), not games; staff
  reports and season bios compared a per-game expectation with a season total, so every skater past ten games read
  "outproducing expectations". Both now compare paces over the season's games.
- **Calibration.** No engine number moved. Quick-sim seasons, six seeds each, 82 vs 84: goals per team-game 3.08 vs
  3.07, best points % .716 vs .693, worst .410 vs .408, spread .070 vs .070; the top scorer 89 vs 94 points, top
  goals 51 vs 51. Per-game rates unchanged, season totals scale with the games.

### Built 2026-12-21: the real rules, season by season

The edition said 2025-26 but opened at $88M, the 2024-25 ceiling, so July 1 2026 jumped $16M. Now, in `leagueRules.ts`:

| Rule | Figure | Certainty and source (read 2026-12-21) |
|---|---|---|
| 2025-26 cap, floor | $95.5M, $70.6M | Confirmed: nhl.com, "NHL, NHLPA announce team payroll ranges for next 3 seasons" |
| 2026-27 cap, floor | $104.0M, $76.9M | Confirmed: nhl.com |
| 2027-28 cap, floor | $113.5M, $83.9M | **Projected** in the same January 2025 note ("subject to potential minor adjustments"). Check in spring 2027 |
| Minimum salary | $775k 2025-26, $850k, $900k, $950k, $1.0M 2029-30 | Confirmed: nhl.com, "new collective bargaining agreement details" |
| Longest terms | 8/7, then 7/6 | Confirmed: same page |
| The day 7/6 starts | September 16, 2026 | Reported (AP, September 15 2026: clubs signing eight-year deals before the deadline). One search result said July 1. The agreement's own text was not read |
| 84 games, at most four preseason games | from 2026-27 | Confirmed: same page |
| After 2027-28 (cap), after 2029-30 (minimum) | +4.5% a year; the minimum moves with the cap | Our own assumption |

- **Which signings fall under which.** The minimum goes with the season a deal **starts** in: every deal of the summer of
  2026, and an extension signed during 2025-26, pays at least $850k. The terms go with the day a deal is **signed**: the
  whole summer of 2026 still signs at 8 and 7; 7 and 6 begin when 2026-27 opens at camp (September 15 here, a day early).
  Not modelled: a club's own man must have been on its roster at the trade deadline to get the seventh year.
- **Deals already signed stay as signed.** `Contract.signedMinimum` marks a deal the new minimum has passed, so it is
  neither raised nor taken for farm pay. A man on farm pay who is called up gets the new minimum.
- **The GM is told** by one mail in June, only in a summer when something changes (`FO_RULES_*`).
- **Mods.** `rules.minSalary`, `rules.maxTermOwnClub`, `rules.maxTermFreeAgent` win for the whole career. A mod with a cap of
  its own keeps the old behaviour (a minimum that moves with its cap, 8/7). A mod at the real cap of its season follows
  the real rules. A mod with no `salaryCap` now opens at $95.5M. A database opened the summer before its season no
  longer has its own cap raised again on July 1.
- **Running careers.** The cap in the save never moves on load. An $88M 2025-26 career is still on the track (`pastCaps`)
  and takes $104M on July 1 2026 as before, so nobody ends up over a lower cap. The season a save is in keeps its $750k
  minimum and 8/7; a save made in June takes the new minimum for that summer's deals.
- **Next yearly update:** when `startYear` moves on, add the old opening cap to `pastCaps` and check the 2027-28 figure.

Measured with `src/engine/audit/leagueRules.harness.test.ts` (autopilot, seeds 2029, 7 and 41, and the real-roster
mod; three opening nights each; 0 critical issues in every run). Generated figures are the mean of the three seeds;
"under floor" and "over cap" are clubs, summed over the three seeds (96 clubs).

| | Before | After |
|---|---|---|
| Payroll on opening night, 2025-26 / 26-27 / 27-28 | 90.0 / 81.0 / 80.4% | 90.0 / 85.4 / 82.4% |
| Clubs under the floor | 0 / 15 / 34 | 0 / 1 / 24 |
| Clubs over the cap | 0 / 2 / 0 | 0 / 4 / 0 |
| Mean room on July 1, 2026 / 2027 | $31.0M / $30.3M | $24.8M / $25.0M |
| Average term, summers 2026 / 2027 | 2.53 / 2.30 years | 2.77 / 2.48 years |
| UFAs signed, summers 2026 / 2027 | 100 / 100% | 98.7 / 97.7% |
| Mod: payroll, 2026-27 / 27-28 / 28-29 | 92.0 / 86.1 / 86.7% | 92.0 / 86.3 / 86.9% |
| Mod: UFAs signed, 2027 / 2028 | 88.1 / 94.3% | 86.3 / 89.9% |

Still open: two dozen generated clubs (of 96) open 2027-28 under the floor, and the lowest club in one seed was at 56%.
Closed 2026-12-21 (docs/CONTRACTS-AUDIT.md, "Leftovers pass"): 10 AI clubs of 96 open 2027-28 under the floor in the
fictional league (5 over all seasons on the imported one), none over the ceiling on any opening night.
