# Contracts audit (2026-12-20)

What the contract system does today, measured rather than read off the code,
and what was fixed. Covers AI re-signing, RFA/UFA status, the free-agent
market, offer sheets, cap compliance and the user's negotiation routes (the
negotiation room, the re-sign window and the FA market). Every number comes
from the harness `src/engine/audit/contractsAudit.harness.test.ts` (excluded
from the suite, skipped unless `CA_RUN=1`).

- **Career pass**: an autopilot career on the mod league
  (`AP_MOD_DB=mods/nhl-ehm/database.json`), `AP_SEASONS=4`, `AP_SEED=2029`,
  user club idx 3. Every step it diffs every NHL and affiliate contract and
  books each new deal by kind (ELC, re-sign, extension, FA, offer sheet,
  trade-and-sign), price as % of cap and % of his ask, term, age and the day
  it was signed. At each opening night it reads the league's books (cap % by
  overall, age and position; payroll spread; over-cap and under-floor clubs;
  unsigned 65+/70+ men; clauses; 35+ deals). On the first day of free agency
  it reads the class: size, quality, RFA/UFA mix, and every RFA rated 70+ who
  reached the market with his old club's books now and on next season's
  books.
- **User battery** (`CA_BATTERY=0` turns it off): on clones of the career
  (`structuredClone` of the snapshot; without the clone the battery mutates
  the live career), each summer, against the club's real expiring men plus
  three stars and three young non-ELC men made expiring on the clone:
  - **negotiation room**: the ask, 0.95, 0.90, 0.85, 0.80, 0.70, 0.55, overpay
    1.15, ask +2y / -2y, one year at 0.90, 0.92 plus full NMC or a no-trade
    list, the same offer repeated (0.85, 0.80, 0.75, up to 30 rounds), a
    good-faith ladder (0.80 rising 2% a round), and what is left after the
    room ends;
  - **re-sign window**: ask, 0.95, 0.90, 0.85, 0.75, ask +2y/-2y, 0.88
    repeated across the window;
  - **FA market**: the top 25 free agents rated 66+ at 0.85x, 0.95x, 1.0x,
    1.1x and 1.25x of the ask, stepped nine days, outcome read.

Run: `CA_RUN=1 AP_SEASONS=4 AP_SEED=2029 HOCKEY_MUTE=1 AP_MOD_DB=... CA_OUT=<file>.json nice -n 15 npx --no-install vitest run src/engine/audit/contractsAudit.harness.test.ts --no-file-parallelism`
(~4.5 min with the battery, ~4 without). Console output is suppressed by the
vitest config; read the `CA_OUT` JSON.

## Headline findings, ranked by what the player feels

| # | Finding | Measured (before) | Status |
|---|---------|-------------------|--------|
| 1 | **AI clubs let their best young RFAs walk for nothing.** The June re-sign check priced the deal against *this* season's payroll with every other expiring contract still counted. | 51 RFAs rated 70+ reached July 1 in four summers, 10 of them 80+: Kindel 86 at 21, Sennecke 86 at 22, Mrtka 86 at 22, Aitcheson 86 at 23, Gauthier 86, Edvinsson 86, Mateychuk 83, Sandin Pellikka 82. Their clubs had $5-19M of next-season room. Kindel signed 7 years at 13.9% of the cap in LA. | **Fixed** a233b007: 13 in four summers, none 80+, all from clubs genuinely at the cap |
| 2 | **Asking again worked.** The agent conceded a share of the gap every round, whether the GM moved or not, with no floor. | The same 75% offer signed 11 of 24 men, depth players at three-quarters of their ask in 5-12 rounds (Devine $3.10M on a $4.13M ask). The same 85% offer walked a star's ask down 15% over 30 rounds (Reinhart $7.93M to $6.75M). | **Fixed** b6715c07: 0 of 25 sign, all pause within 2-9 rounds |
| 3 | **Good-faith bargaining was punished, and the two routes disagreed.** A good-faith ladder from 80% could pause a star after two rounds. The re-sign window's counter was the full ask less a sliver, the same every time. | Ladder 0.80 +2%: 15 of 24 signed, 9 paused (stars after 2 rounds). Window: 0.90 and 0.85 countered 25 of 25 at ~99% of the ask; 0.88 tabled thirteen times, countered thirteen times. Room grinds to 75%, window demands 99%. | **Fixed** b6715c07: ladder signs 20 of 25 at 88-100% of the ask; the window counters at the camp's floor (90-97% of the ask) and tabling it is a yes |
| 4 | **A no-move clause bought a discount from anyone.** An unasked-for full NMC was worth ~4-5% of salary even to a 24-year-old depth forward. | 0.92 + full NMC signed 12 of 24, more than the full ask with no clause (11 of 24). | **Fixed** 21993390: 8 of 25 |
| 5 | **The stated ask didn't sign.** Men who expect a clause refuse their own salary and term without it. The screen does show "wants full no-move protection", but the builder opened every offer with no clause and no bonus. | "Ask" with no clause: 10-13 of 24-28 open, not signed. | **Fixed** b6715c07 (agent names the missing clause) and 11070155 (the builder starts with his clause and bonus): full ask as seeded signs 28 of 28 |
| 6 | **Once clubs could afford their own men, the July 1 class thinned.** With #1 fixed, every UFA a club wanted and could fit re-signed in June. | UFAs rated 70+ reaching July 1: 8, 7, 8, 13 a summer (before #1: 16, 10, 16, 19). | **Fixed** efa016f0: some unrestricted men test the market by personality; 10, 12, 16, 20 a summer; unsigned 70+ at opening night still 0 |
| 7 | **No RFA discount.** RFA re-signings price at the full open-market ask. | RFA 75-79 re-signed at 6.2% of the cap vs UFA 75-79 at 5.2%; ask share 1.0 for every RFA band. Real RFAs (bridge deals, arbitration comparables) sign under UFA value. | **Fixed** 8f01551c: restricted years 20% under market (10% with arbitration rights); RFAs re-sign at 0.90-0.93 of market; 75-79 RFA 5.5% vs UFA 5.3% (the UFA band includes 31+ veterans on age discounts) |
| 8 | **AI clubs never extend in-season.** Every AI re-signing happens in one June batch. | ~250-300 AI re-signings a summer, 1 AI "extension" in four seasons. No star extension news in the winter. | **Fixed** e0eb8f36: 43, 34, 30, 19 early AI extensions a season (summer 60, fall 43, pre-deadline 23 over four), each a news line |
| 9 | **35+ multi-year deals.** | First read was inflated: the harness reported summer terms one year long (fixed 11070155). Corrected: 61 multi-year deals for men 35+ in four summers, 22 of them for men 38+ (Ovechkin at 42, Giroux at 39, Crosby at 40). | **Fixed** ebe322ef: two years at most from 35, one from 38, a year more for the elite; 38+ multi-year 22 to 1, 35+ 61 to 37 |
| 10 | **A few AI clubs open the season over the cap.** | 1-3 clubs a year at 100.2-106.1% (MIN 106.1% in 2028). Cause after #1: the AI opening chart promoted farm men with no cap check (every day-0 case). | **Fixed** 6cab6d9f: 2026 none, 2027 DET 100.4% (a day-one emergency recall, LTIR-style), 2028 STL 100.0% (every farm option already at the minimum). TOR 2025 is the imported real roster |
| 11 | **Offer sheets: one a year, never matched.** | AI-AI offer sheets 1 a year, all walked (Wallstedt G 89 MIN to PIT at 16.3% x8). The owner checked this season's books, with every expiring deal still on them. | **Fixed** ebe322ef: next-season books, and an owner short of room for a good young man sends a depth contract down to match; the one AI-AI sheet in the re-run was matched. The GM's own sheets now get the same owner: a good young man (24 or under, 76+) on a sheet no more than 35% over his ask is matched at the odds of a club that can fit him, and the room is made once the owner decides to match (offerSheetClearRoom.test.ts: 0 of the cap-tight cases matched before, most now) |
| 13 | **Arbitration rights did nothing in the room.** An RFA with arbitration rights asked his club the same price as one without, and only the player could ever take a case to a hearing. Filings were read off his market ask. | Every arbitration-eligible RFA opened at his full own-club price; the club had no way to file. | **Fixed** (arbitration ceiling): his ask of the club is capped at 5% over the comparables award (the median cap hit of men at his position within 2 points and 3 years of him) for the years the club controls; the June row shows that figure and lets the GM take him to a one- or two-year hearing; both sides' filings centre on the comparables. Bound for 21 of 31 eligible RFAs over four Junes, median 4-8% off, never above his own-club price |
| 14 | **Injury call-ups put AI clubs over the cap with nothing behind it.** Emergency recalls ignored the cap (icing a lineup comes first) and no AI club ever used LTIR, so a capped-out club with a man out long-term simply sat over the ceiling. | 558 of 26,257 in-season AI club-days over the ceiling in four seasons (2.1%), 82 crossings, almost all an injury call-up at $0.75M; worst 102.8%. | **Fixed** (LTIR bookkeeping): a club with no room for the cheapest call-up puts the man he covers on LTIR first when he is out 10+ games (his hit is the relief; the GM's AGM says so in the call-up note); a recall made with no room carries the CBA emergency exemption only while the club would be short of 12F/6D/2G without him; once the hole is filled an over-the-cap AI club sends him down at once or puts him on waivers. Compliance club-days over: 388 (-30%), worst 102.6%; the rest are mostly the two-day waiver window. Clubs still decide on the gross figure, so neither relief buys new salary |
| 12 | **Top goalies are priced like scoring stars.** | Goalie asks follow the skater curve: Logan Thompson extended one year at $17.7M, Scott Wedgewood re-signed at $11.75M; goalies 78+ went from 4.8% to 7.0% of the cap over four seasons. Re-run on the merged tree: backups' median 2.9-4.2% of the cap, backups rated 75-84 at 4.6-6.7%, ten backups a year over 3%. | **Fixed** (goalie curve): goalies are paid for starting. Backups' median 1.6% (75-79 backups 1.8-2.8%), starters' median 4.9-5.6%, 90+ starters 7.8-8.1%, top goalie deal 8.9% (was 14.0%); Wedgewood's one-year extension at 35 8.5% (was 11.3%) |

Checked and **healthy**:

- **Market timing.** 70+ free agents: 78 signed on day one, 24 on day two, 2
  on days four to seven; the wider class trails out through camp (preseason 42,
  in-season 39). That is the July 1 frenzy and slow tail the NHL has.
- **Nobody good left unsigned.** Unsigned men rated 70+ at opening night: 0
  every year, before and after the fixes.
- **No salary drift.** League average salary 3.9-4.2% of the cap every year;
  24-27 men over 10% of the cap, 4-7 over 13%, top deal 13-17%. Payroll median
  93-95% of the cap; no club under the floor.
- **Price by quality.** Median cap share by overall: 70-74 ~4%, 75-79 ~5.3%,
  80-84 6.3-6.8%, 85-89 7.5-8.2%, 90+ 7.5-9.1%. The shape is right; the 90+
  band sits low because several stars are on older deals.
- **FA market bids.** Tabled user offers at 0.85x and 0.95x of the ask lose
  15 of 15; 1.0x wins 3 of 6, 1.1x 4 of 4, 1.25x 5 of 5. A real market: the
  ask is the going rate, not a discount.

## User routes against FM and EHM

In FM, the agent names a demand, the club counters, and the agent's patience
runs out if you keep tabling the same thing; meeting halfway is how deals
close. EHM's contract screen has the agent answer a single offer with
accept / reject / counter at a figure. Before this pass the room did the
first badly (repeating worked) and the window did the second badly (the
counter was the ask). Now both routes share one floor (`walkAwayRatio`,
90-97% of the opening ask by agent style and loyalty): the room only moves
when you move, the window counters at that floor, and tabling that counter
signs.

## Exploits checked

- **Re-asking**: fixed (#2). The acceptance bar is now fixed for the session,
  so the same offer can't re-roll into a yes either.
- **Term tricks**: ask +2y at the ask salary is refused or countered above
  the ask (term priced by `termPriceMultiplier`); ask -2y at the ask salary
  signs 7 of 25 in the room, 24 of 25 in the window. Short term at full money
  is a fair deal for the player, so this one stays.
- **Clause bribes**: fixed (#4).
- **Signing everyone cheap**: the floor (#2) and the FA market (#5 in the
  healthy list) both close this. The lowest price any battery offer signed at
  after the fixes is 88% of the ask, through good-faith steps.
- **Walking after a lowball**: UFA stars walk after repeated lowballs in the
  room; RFAs pause and the window stays open. Room and window keep separate
  patience pools, which is forgiving rather than an exploit, because the
  window now has the same floor.

## Leftovers pass (2026-12-21)

Measured with `src/engine/audit/marketLeftovers.harness.test.ts` (`ML_RUN=1`; autopilot, seeds 2029, 7 and 41,
three seasons each, on the fictional league and on the imported database). AI clubs only; counts are summed over
the three seeds. 0 critical autopilot issues before and after.

| Leftover | Before | After |
|---|---|---|
| AI clubs over the ceiling on opening night (fictional / imported) | 4 / 17 | 0 / 0 |
| AI club-days over the ceiling as the day's lineups are set (fictional / imported) | 449 / 1,479 | 0 / 2 (both on the wire) |
| AI clubs opening 2027-28 under the floor, fictional (and all seasons, imported) | 14 (2027-28) / 24 | 10 / 5 |
| September floor signings, fictional, summers 2027 / 2028 (median times his ask, biggest deal) | 118 (1.9x, $7.35M) / 105 (3x, $9.23M) | 80 (2x, $5.90M) / 23 (2x, $5.40M) |
| September floor signings, imported, summers 2027 / 2028 (median times his ask, biggest deal) | 74 (2x, $7.43M) / 74 (2.65x, $7.73M) | 44 (1.9x, $6.60M) / 38 (1.5x, $5.45M) |
| AI clubs filing for arbitration (fictional / imported, 9 club-seasons) | 0 / 0 | 14 / 38 |
| Cap dumps giving away a man worth a 5th-round pick or more (fictional / imported) | 10 of 34 / 21 of 41 | 3 of 34 / 14 of 29 |
| Headline pending free agents on non-contenders a week out who were traded (imported) | 11 of 62 | 29 of 78 |
| Hot part-time goalies: priced by share | see below | left as is |

What changed:

- **The ceiling** (`Career.fitUnderCeiling`). An AI club over it gets under it the way a real one does: a man out
  long enough goes on LTIR, then one contract goes down (the weakest man whose money covers it, a scratch before a
  regular, never one of the club's nine best or a no-move man; a cheaper farm man comes up when the lineup needs the
  spot). In season a man who needs waivers goes on the wire. It runs with the daily lineups and once more after the
  NHL/AHL split at the rollover. Before, only an emergency call-up could be sent down for the cap, and clubs carried
  an overage from the summer cushion into the season. A man named in a deal the GM is waiting on is left where he is
  (the deal checks the cap itself when it closes).
- **The floor.** The real cause was the rollover itself: `stockFreeAgentMarket` tore up depth deals for free to fill
  the market and never looked at the floor, so the men a club had just signed to reach it were the first ones cut.
  It now never cuts a club under the floor in season (camp cuts still feed the tryout pool;
  the rollover tops the club back up). Then: a club headed under the floor in June
  keeps a man it would have let walk and pays its own the market price plus the same bounded premium it bids in July
  (`floorPremium`, at most 30%); in July it bids that premium on free agents; at the rollover it brings the money it
  has on its farm up first (`aiFloorRecalls(true)`), and only buys for seats the first roster cut leaves alone, at
  most twice the man's ask (it was three times: a fourth-liner drew $7.5M). The day's roster cut sends the cheapest
  man down when every choice leaves a club short. What is left: clubs within 1-5% of the floor whose extra money is
  in men who do not make the lineup.
- **Arbitration** (`Career.aiElectArbitration`). An AI club may file on one restricted man a summer: hearing rights,
  overall 60+, an ask well over what comparable men earn (at least 10% and 0.4% of the cap), and not when the award
  would be under 60% of his ask. A club files when the ask doesn't fit its books, or when a disciplined GM has three
  better men; never over one of its three best. The sides settle on the midpoint of the filings for up to two years.
  It goes on the transactions wire. About one or two a season in the fictional league, four in the imported one.

Hot backup goalies: not a real problem, left as is. Part-time goalies (standing under 0.7) followed into the next
season: the hot ones (.915 and up, 22 of them) stopped .897 the next year in 16 games and none became a starter;
the middle group (84) stopped .898 and 18 became starters. In season, of 148 men without a starter's year who had
half their club's starts 24 games in, 136 went on to a starter's load. Weighting the read by sample would misprice
those 136 to protect against a short hot run that does not last anyway.

## What's left, ranked

Leftovers pass (2026-12-21): the four items below are done (see above). Third pass (2026-12-20): goalie pricing (#12), the arbitration ceiling and
club-elected hearings (#13), AI owners clearing room for the GM's offer
sheets (#11), and LTIR plus the emergency exemption for call-ups (#14) are
done. Still open:

- A capped-out AI club that waives a call-up stays over the ceiling for the
  two days he sits on the wire; real clubs send someone waiver-exempt down
  instead (#14 residual, ~388 club-days in four seasons).
- AI clubs never use club-elected arbitration themselves, and AI re-signings
  don't read the arbitration ceiling (only the GM's room and June window do).
- Goalie standing reads games played; a hot backup who took the net late in
  a season is priced by his share, not by how he played.

Second pass list, kept for the record:

1. Goalie pricing (#12): a goalie curve of its own, so a starter is paid like
   a starter and not like a 90-point winger.
2. RFA leverage in the room: the restricted price applies, but arbitration
   comparables don't yet cap an RFA's ask the way a hearing would.
3. User offer sheets still read the owner's match odds off overpay and fit
   only; an AI owner doesn't yet clear room to match the GM's sheet.
4. In-season emergency recalls can still put a club a call-up over the cap
   with no LTIR bookkeeping behind it.

## What a Cup does to a price (2026-12-27)

Until now every champion asked 4% more for two summers, whatever he did, and the trade market did not know it. Now
`economy.ts` `cupLift` reads the run: playoff MVP 12%, the starting goalie and the club's top three scorers 8%, the
next three 5.5%, a regular 3.5%, a man who hardly dressed 1%. All of it the first summer, 60% the next, a quarter the
third, never more than 15% together. The ask and the market's fair salary for him both carry it, so paying the new ask
does not read as an overpay (docs/VALUE.md).

Measured (seed 515, 2026-12-27). One champion's 23 men the summer after: asks up 0 to 12%, 3.5% for a regular, 12% for the playoff MVP ($7.7M to $8.7M). Four seasons with the lift and without it, mean salary as a share of the cap: 3.676, 3.535, 3.534, 3.563% against 3.674, 3.551, 3.526, 3.574%. No drift.

An offer sheet's compensation is the suitor's own picks changing hands. Until 2026-12-27 a rival paid the GM with new copies and kept its own, so one pick could stand in the draft twice (`payOfferSheet`).
