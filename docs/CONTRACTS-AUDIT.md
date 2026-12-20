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
| 5 | **The stated ask didn't sign.** Men who expect a clause refuse their own salary and term without it. The screen does show "wants full no-move protection", but the reply didn't say what was missing. | "Ask" with no clause: 13 of 24 open, not signed. | **Partly fixed** b6715c07: the agent now names the missing clause when money and term already match |
| 6 | **Once clubs could afford their own men, the July 1 class thinned.** With #1 fixed, every UFA a club wanted and could fit re-signed in June. | UFAs rated 70+ reaching July 1: 8, 7, 8, 13 a summer (before #1: 16, 10, 16, 19). | **Fixed** efa016f0: some unrestricted men test the market by personality; 10, 12, 16, 20 a summer; unsigned 70+ at opening night still 0 |
| 7 | **No RFA discount.** RFA re-signings price at the full open-market ask. | RFA 75-79 re-signed at 6.26% of the cap vs UFA 75-79 at 5.31%; ask share 1.0 for every RFA band. Real RFAs (bridge deals, arbitration comparables) sign under UFA value. | Open |
| 8 | **AI clubs never extend in-season.** Every AI re-signing happens in one June batch. | ~250-300 AI re-signings a summer, 1 AI "extension" in four seasons. No star extension news in the winter. | Open (feature-sized) |
| 9 | **35+ multi-year deals are common.** | 209 multi-year deals for men 35+ in four summers (~52 a year), some at 39-40 on three years (Zuccarello 40 x3, Palat 36 x3 at a fringe rating). Most are farm or minimum deals; the cap charge on retirement does apply. | Open, low |
| 10 | **A few AI clubs open the season over the cap.** | 1-3 clubs a year at 100.2-106.1% (MIN 106.1% in 2028). After #1: 1 a year at 100.3-103.2%. | Open, low |
| 11 | **Offer sheets: one a year, never matched.** | AI-AI offer sheets 1 a year, all walked (Wallstedt G 89 MIN to PIT at 16.3% x8). One at the user in four years. Frequency is right; a club never matching is not. | Open, low |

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

## What's left, ranked

1. RFA leverage discount (#7): RFA asks priced a step under the UFA ask, for
   the AI and the user alike, with arbitration comparables as the ceiling.
2. AI in-season extensions (#8): contenders lock up their stars in the
   winter, and the news says so.
3. Clauses in the shown ask (#5): an option to seed the offer builder with the
   clause he wants, or show its price next to the demand.
4. 35+ term (#9) and the last over-cap openings (#10).
5. AI matching offer sheets (#11).
