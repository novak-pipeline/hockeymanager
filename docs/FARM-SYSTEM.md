# League Pipeline & Farm System

The agreed design for multi-tier leagues. Phase 1 (this doc's focus) is the
**farm system**: an AHL affiliate per NHL club. Phases 2+ (juniors, one
Europe/KHL) reuse the same machinery and are deferred.

## Core principle: an affiliate is just another `Team`

The expensive-looking option is splitting `Team.roster` into `nhlRoster` /
`ahlRoster` (ripples to 50+ callsites). We do **not** do that. Instead:

- Each AHL affiliate is a full `Team` object stored in the same
  `LeagueData.teams` map as NHL teams. Every per-team system (lineup repair,
  quick-sim, box score, standings row, finances) works on it unchanged.
- A **call-up/send-down** moves a `PlayerId` from one team's `roster` to the
  affiliate's `roster` and calls `repairLines` on both. No new roster model.

This keeps the change additive instead of invasive.

## Data model (all additive / optional)

`Team` (domain/team.ts):
- `tier?: 'nhl' | 'ahl'` — absent = `'nhl'` (back-compat).
- `parentTeamId?: TeamId` — set on AHL teams, points to the NHL parent.
- `affiliateId?: TeamId` — set on NHL teams, points to the AHL affiliate.

`League` (domain/league.ts):
- `ahlTeams?: TeamId[]` — affiliate ids (parallel to `teams`).
- `ahlSchedule?: ScheduledGame[]` — affiliate games.
- `ahlStandings?: Standing[]` — affiliate standings.

Because these live inside `leagueData.league` and the AHL `Team`s live inside
`leagueData.teams`, they serialize with the existing `serializeLeagueData` and
old saves (which lack them) load fine — `validateSnapshot` only checks the v1
required core. AHL teams that aren't in `league.teams` never appear in NHL
standings/schedule/draft, so existing loops are untouched.

## Simulation

- `advanceDay` also sims that day's `ahlSchedule` games via `quickSimGame`,
  applying results to `ahlStandings` and player stats, but **lightweight**: no
  rivalry/news/special-teams/morale side-effects (those stay NHL-only).
- AHL game seeds derive from a **separate** namespace so adding the farm tier
  does not perturb the NHL RNG stream — calibration and existing sim tests stay
  green.
- AHL games are never watched in v1 (quick-sim only, no box score / 3D).

## Roster movement

- `callUp(playerId)` / `sendDown(playerId)`: validate the source team keeps
  legal minimums (≥12 F, ≥6 D, ≥2 G implied by lineup repair), move the id,
  repair both lineups, log a transaction + news for the user's org.
- Two-way contracts: AHL assignment does not change the NHL cap hit for v1
  (waivers and one-way/two-way cap nuances are deferred).
- AI orgs auto-assign at season start and after injuries: keep the best ~23 by
  overall on the NHL roster, the rest on the affiliate.

## Development (makes the decision matter)

Offseason `developPlayers` already scales growth by `gamesPlayed`. Extend it so
a young player's growth toward potential is driven by **ice time across both
tiers**: a 19-year-old playing big AHL minutes develops well; the same player
scratched/buried in the NHL stagnates. This is the core farm-system payoff.

## Roster source

- **Fictional generator** (ships clean): generate one affiliate per NHL team
  with lower-overall depth players + the org's youngest prospects.
- **EHM importer** (dev only, gitignored): extend `scripts/dev/import_ehm.py`
  with an AHL-club → NHL-parent map, pulling each affiliate's real roster from
  the export; backfill from NHL-club overflow where an affiliate is thin.

## Deferred (Phase 2+)

Juniors (CHL) and one Europe/KHL as **feeder** leagues with a rights/reserve
list (drafted juniors keep playing in their league until signed); draft pulls
from juniors; sign imports. Same multi-league plumbing as above; also the
foundation the parked pro/rel "World Mode" would reuse.

## In the system: the real rules (work queue L, looked up 2026-12-22)

The NHL-CHL transfer agreement is a private document, so these come from public
reporting and team explainers; each rule names its source. The game's version
of each is in `src/engine/league/prospectMoves.ts`, its seasons' calendar in
`AMATEUR_SEASON_CLOSE`, and the 19-year-old exception is a rules toggle
(`LEAGUE_RULES.chlTeenAhlFrom`, on from 2026-27).

**Major junior (OHL, WHL, QMJHL)**
- A player drafted out of the CHL can't be sent to the AHL or ECHL until he is
  20 (by December 31 of that season) or has played four junior seasons. Until
  then it is the NHL club or back to his junior club. The rule binds only
  drafted or NHL-signed players; an undrafted junior can turn pro at 18.
  (DK Pittsburgh Sports, "Primer: Understanding NHL-CHL transfer agreement",
  2019 and 2021; Pension Plan Puppets on Nick Robertson.)
- He can play up to nine NHL games at the start of a season as a look. Sent
  back before the tenth, his entry-level deal slides a year (18- and
  19-year-olds); the tenth game and the year counts, even if he is returned
  afterwards. (DK Pittsburgh Sports primer, the Sprong example; PuckPedia's
  slide tracker for the age-on-September-15 detail.)
- Once returned to junior he can't come back up until his junior club's season
  is over, playoffs included. (DK Pittsburgh Sports primer.)
- When the junior season ends, a restricted junior may play in the minors on an
  amateur tryout for the rest of the season and the AHL playoffs, and the same
  rules bind him again in the fall. An amateur-tryout player who has played an
  NHL game that season is not eligible for the AHL playoffs. (DK Pittsburgh
  Sports primer, Jan Drozg; NHL.com AHL Notebook "players to watch after CHL,
  NCAA seasons end"; Russian Machine Never Breaks on Ryan Leonard, 2025-05-16.)
- From 2026-27 each NHL club may place one 19-year-old CHL player in the AHL a
  season, under the 2025 CBA memorandum. Reports differ on the details (one
  says former first-round picks only) and the CHL's final terms weren't
  confirmed when this was written. (Russian Machine Never Breaks, 2025-07-10;
  TSN, "CHL navigates new era of player movement"; Daily Faceoff on the
  19-year-olds playing in the AHL.)
- The agreement was extended to June 30, 2029. (The Hockey News.)

**College (NCAA)**
- A drafted college player signs when his team's season is over; signing a pro
  deal ends his NCAA eligibility, so the deal waits for the last game. Players
  whose college seasons end before the NHL's can sign and play right away.
  (Daily Faceoff, "Why it's risky for college players to burn entry-level
  contract years"; The Hockey Writers on the NCAA signing frenzy.)
- Signing late in the season and playing burns the first year of the
  entry-level deal for anyone too old to slide (Drew Fortescue, Cole Hutson,
  Lane Hutson are recent cases). The alternative is an amateur tryout with the
  AHL club for the stretch and an entry-level deal that starts next season.
  (Daily Faceoff; The Hockey News on Drew Fortescue; Russian Machine Never
  Breaks on Cole Hutson, 2026-03-15.)
- A player leaving college before 20 may play in the minors from 18. (DK
  Pittsburgh Sports primer.)

**Europe**
- A signed 18- or 19-year-old can be loaned back to his European club without
  burning a year of his deal (the same slide as junior, nine NHL games or
  fewer); at 20 the loan still happens but the year counts. A European
  assignment clause is negotiated, not automatic. (Flyers prospect directory on
  NHL.com; Pro Hockey Rumors on William Eklund; PuckPedia.)
- The transfer agreements with most federations give NHL clubs four years to
  sign a European pick, and a club can buy a player out of a European contract
  for a fee; there is no such agreement with Russia, so KHL contracts must be
  honoured. A player leaving Europe before 20 can play in the minors from 18.
  (Pro Hockey Rumors on the Swedish agreement, 2022; DK Pittsburgh Sports
  primer.)
- Age changes the first deal (CBA Article 9): from 25 to 27 a first contract
  is a one-year entry-level deal, except for a player with several recent
  seasons as a European pro, who signs a standard contract; from 28 there is
  no entry-level deal at all. The In the system tab says "standard contract"
  for European rights holders of 25 and up, and for anyone 28 and up.

**What the game does with them**
- Roster screen > In the system lists every prospect the club holds who plays
  outside its two rosters: league, club, this season's line, age, player type,
  stars, ceiling, contract, his club's season (in season, in the playoffs,
  season over) and whether he can come up today, with the reason in plain words
  when he can't.
- Amateur regular seasons close on the real calendar (CHL March 22, NCAA
  March 15, USHL March 29, Europe March 8), even when the world sim's schedule
  ran out sooner. A club in its league's playoff field is still playing until
  the league crowns its champion; a club outside it is done at the close.
- Signed CHL kids under the rule: camp decides in the fall; mid-season the
  move is refused; once his club is done he can join the big club, or the farm
  on an amateur tryout (the farm is shut in the NHL playoffs, its own playoffs
  are over by then). In the summer the kids brought up for the stretch go back
  to junior, and signed ones report to camp in September like every signed
  junior. The one 19-year-old AHL spot can be used in the summer or between cut
  day and opening night; the next 19-year-old is told who holds it.
- Unsigned picks need an entry-level deal first (Offer deal opens the talks); a
  college kid's deal waits for his team's season. Signed Europeans on loan come
  over when their club's season is done.
- The nine-game look shows on each signed kid's row ("3 NHL games this season.
  7 more and this year counts on his deal.") and in the call-up mail.
- The NHL roster limit and the cap apply to every call-up, as they do to a farm
  recall.
- Fun over realism: the amateur tryout is offered to a signed kid (whose deal
  in the game is already running) rather than modelled as a separate contract,
  and unsigned picks don't get tryouts: sign him, then bring him up.
- Roster Planner > Next season is the lineup board: four lines, three pairs,
  two goalies. The big club less the men pencilled out, plus anyone pencilled in
  from the farm or the system; each spot is a pick-list and the board fills the
  rest by ability. Each man shows his player type and what stands in his way
  (no deal for next season, unsigned, junior-age). Planning only: nothing is
  signed or moved until the GM makes the move.

## One level below the farm (27 December 2026)

Rules in `src/engine/league/lowerFarm.ts`, moves in `career.ts` (`sendLower`, `recallLower`, `tickLowerFarms`), the block
in `LowerFarmPanel.tsx`, places in `src/data/placeCoords.ts`, mod field `ModTeam.lowerAffiliate`.

What the real rules say, in our own words:

- **Who can be sent.** A man on an entry-level deal can be assigned to the ECHL without being asked. Others have a say.
  (CBA article 9.5 as explained at flamesnation.ca, "CBA School: Article 9"; the CBA text itself was not checked.)
- **Waivers.** They stand between the NHL and the minors, not between the AHL and the ECHL. (pensionplanpuppets.com, waivers
  explainer; Wikipedia, "Waivers (NHL)".)
- **Contracts.** He is on loan: same deal, same pay, and still one of the 50. Only men returned to junior, and a few in
  Europe, come off that list.
- **Teenagers.** Drafted out of major junior, a man under 20 can play in neither the AHL nor the ECHL.
- **Affiliations.** In 2025-26 thirty of 32 clubs had one and nobody shared; the season before, two shared; for 2026-27
  it is 29. A few change every summer. (prohockeyrumors.com, "AHL, ECHL affiliations for 2025-26"; echl.com FAQ.)

What the game does with them:

- 32 big clubs, 20 below, in both worlds. Every big club has one: twelve clubs serve two and eight serve one. In reality
  there are about as many clubs as teams; here sharing is the price of nobody being left without.
- At most five men and one goalie per big club, so a shared club still has a lineup of its own.
- "Having a say" is: past the entry-level deal, 80 big-league games, or 28 and on a big-league deal, and he says no.
- The farm keeps 12 forwards, 6 defencemen and 2 goalies who can play. Short of that, a man comes back by himself.
- Development: a game there is worth 0.7 of a farm game. His points are read against what men of his rating score there
  (3.3 times the pro par, measured), and the reading stops at par: he can fall short, he can't run it up.
- He has to come back to the farm before he can be called up or traded.

## Where they play next (work queue 11f, 2026-12-23)

Every summer, once the draft is done, each drafted kid who still has a choice weighs where to play next season
(`src/engine/world/prospectChoice.ts`; the career side is `openProspectSummer`, `adviseProspect` and
`settleProspectChoices`). It covers the whole league's drafted kids, not just yours, plus undrafted standouts stuck in the
second-tier junior loops, so they are seen before their draft.

- **What he may do.** College closes once an NHL deal is signed. Major junior players can go to college (real rule since
  August 2025). US junior only moves up. Europeans can step up to the men's league at home from 18. College kids stay put.
- **Who calls.** Only clubs he would dress for, one per league: the best offer. A share of kids get a college place, by
  route and age (`collegeOffer`, my estimates); few Europeans cross.
- **What he weighs.** Better hockey, ice time, schooling, home, and the place he knows, each by his own taste.
- **Your say.** On Roster > In the system you tell him which club you would pick. It counts for up to `ADVICE_WEIGHT`, more
  for a loyal kid, less when his camp is holding out. It turns a close call and never a clear one. He settles it before
  opening night and one mail says where they went and whether they listened. His contract and your rights are never shortened.

Counted with `prospectChoice.harness.test.ts` (seed 2029, drafted kids, first summer):

| | Import | Fictional |
|---|---|---|
| Major junior, 18 and 19: stay / college | 59 of 126 / 57 | 43 of 85 / 42 |
| US junior (USHL), 18 to 20: to college | 30 of 41 | 18 of 24 |
| NAHL, 18 to 20: still there | 0 of 1 | 2 of 36 |

Two seasons played on in the fictional world: drafted kids in the NAHL 35, then 1, then 0; every junior league and the
colleges keep 23 to 26 men a club.
