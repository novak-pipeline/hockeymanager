# Trading audit (2026-12-20)

What the trade system does today, measured rather than read off the code, and
what was fixed. Every number comes from the harness
`src/engine/audit/tradingAudit.harness.test.ts` (excluded from the suite).

- **Part A** (`TA_RUN=1`): an autopilot career on the mod league
  (`AP_MOD_DB=mods/nhl-ehm/database.json`), `AP_SEASONS=3`, `AP_SEED=2029`. It
  books every AI-AI deal (month, window, shape, seller/buyer posture and rank,
  every player and pick moved, market value of each side) and, at the opening
  of each season and in deadline week, fires a battery of user offers at every
  club: fair (1.0x market), overpay (1.5x), underpay (0.6x), junk for a star,
  two firsts and a second for a star, cornerstones at 2x, no-trade-clause
  targets, a cap-breaking deal, a salary dump with and without a sweetener.
  It also re-asks with a re-seeded mood (does asking again work?), takes every
  counter and re-proposes it (does the partner honour its own counter?), and
  checks buy-low/sell-high arbitrage between rebuilders and contenders.
- **Part B** (`TA_DESK=1`): a fresh career on the club with the most cap room,
  ~35 match days in, live `proposeTrade` to eight clubs through the real
  pending queue; reads counters, news and the desk draft exactly as the UI
  would.

Run: `TA_RUN=1 AP_SEASONS=3 AP_SEED=2029 HOCKEY_MUTE=1 AP_MOD_DB=... TA_OUT=<file>.json nice -n 15 npx --no-install vitest run src/engine/audit/tradingAudit.harness.test.ts -t "AI market" --no-file-parallelism`.
Console output is suppressed by the vitest config; read the `TA_OUT` JSON.

## Headline findings, ranked by what the player feels

| # | Finding | Measured (before) | Status |
|---|---------|-------------------|--------|
| 1 | **Counters were lies.** The counter said "add X" (one asset priced at the stated gap); proposing exactly that was refused most of the time. | Stated single-asset counter accepted 30 of 107 (28%). In the desk run the partner turned down its own counter 6 of 6. | **Fixed** d771e321: 112 of 113 accepted |
| 2 | **Fair offers read "not close".** A 1.0x market offer was accepted 3-13% of the time and almost never countered; the refusal said "a mid-round pick more" while the honest price was much higher. | Fair offers countered 1 of 30 (opening) and 0 of 30 (deadline week). Honest addition median 0.85x the target's value for a fair offer (so a fair mid player really costs ~1.85x). | **Fixed** cc2aa794: near misses come back as one-click counters (6 of 30 and 4 of 30); refusal text names the honest price |
| 3 | **No market read.** Nothing tells you whether a player is in demand before you commit (EXCELLENCE gap 8). | n/a | **Fixed** 8628655d: THE MARKET block on the deal desk |
| 4 | **The deadline has no names.** Good pending free agents sold in October-January; deadline week was depth swaps. | 3 headline expiring rentals (value >= 10) in Feb/Mar over 3 seasons vs 12 sold Oct-Jan. Deadline-window median moved value 6.5. | **Fixed** 23ff4ec5: 3 > 6 at the deadline, 12 > 3 in the fall |
| 5 | **AI flips players.** A man bought is sold again the same league year. | 50 player-years traded 2+ times in a year, some three times (Cooley CGY > PIT > CAR; Sandin WSH > STL > BUF). | **Fixed** 23ff4ec5: 50 > 36 |
| 6 | **Fair value is ~1.85x market for the user.** The partner's book (keep premium on own players, consolidation of the incoming side) means the market numbers on the desk undersell the real price. | Fair 1.0x accepted 3-13%; 1.5x accepted 14-43%. | Open (now *said* honestly by counters and refusals; the gap itself is design) |
| 7 | **NTC targets are flat non-starters.** No way to ask the partner to have his player waive. | 31 of 31 NTC targets refused, no counter. | Open |
| 8 | **Arbitrage exists but is small.** Buy from a rebuilder, sell to a contender. | O'Reilly bought from NSH at 27.1, BUF would pay 41.7. Small sample, needs the user to hold a roster spot and cap. | Open, low |
| 9 | **Firsts move too often.** | 96 firsts in 3 seasons (32/season); the real league moves far fewer, most of them at the deadline. | Open |
| 10 | **"Rental" label/rationale wrong for term.** The rental shape moves 2-year men too and the news says "for the run". | 101 "rental" deals, own classification finds 16 true rentals. | Open (text only) |
| 11 | **Fresh career can start over the cap.** | Imported club idx 3 was $3.5M over at day 44 with no GM action: every offer refused "shed salary first". | Open (separate bug) |
| 12 | `proposeTrade` does not validate ownership up front; a stale asset only fails at delivery ("pieces had moved"). `acceptTrade` skips the `cqTradeDone` consequences. | Seen in the persist loop. | Open, low |
| 13 | Draft-floor pick swaps are dated May (the draft date), inflating May in the monthly table. | 36 of 240 deals. | Cosmetic |

Exploits checked and **not** found: underpay never accepted even with 10
re-seeded asks (mood flips a fair offer 1 time in 30, never an underpay); junk
for a star 0; two firsts and a second for a star about 1 in 20 (plausible);
silent refusals 0; dump plus a second 100% accepted, dump for nothing accepted
19 of 26 at the 2025 opening (the "dumps" were positive-value players: a real
GM takes a useful player for free).

## AI-AI market (before)

3 seasons, seed 2029: **80 deals a season** (90/77/73). Real NHL: roughly
70-110 trades a season counting minor-league and future-considerations deals,
40-60 involving regulars; deadline day 16-24. Our band in
`docs/LEVER-AUDIT.md` is 70-130, so volume is right.

- By window: in-season 100, offseason 93, deadline day 47 (15.7/season, in band).
- By month: Feb 63, Jul 57, May 36 (draft swaps), Oct 30, Jan 21, Dec 18, Nov 15.
- Shapes: rental 101, prospect-for-vet 53, pick swap 36, hockey 32, goalie 10, cap dump 8.
- Sellers: rebuild 124, retool 67, contend 49. Buyers: contend 160.
  Median seller rank 18, buyer rank 11. The direction is right.
- Players moved 319: median age 27, overall 69, 26 at 80+, 123 expiring.
- Picks moved 377; firsts 96. Retained salary in 53 deals.
- Value balance: median ratio 0.97 (fair); 5 deals flagged absurd (Batherson,
  82 overall, for a first and a second; free giveaways of Hayton, Robertson,
  Drury; a rebuilder taking Matt Roy at -20 value).

## Deadline rentals held, flip cooldown (23ff4ec5)

Two changes in `aiMarket.ts` / `career.ts`:

1. A seller holds a pending free agent worth >= 12 in-season until the deadline
   approaches (proximity 0.5), unless he has to go: he wants out, he has no job
   (logjam), or the club is actually over the cap. The first version exempted
   every "surplus" reason; the trace showed `expiring` (the reason itself) and
   `capSqueeze` (tight to the cap, most of the league) let nearly everyone
   through, so it held nobody. In deadline week the weight on a candidate grows
   with his value, so the good ones go first.
2. `TRADE_COOLDOWN_DAYS` 30 > 120: a club does not buy a man to sell him. 120
   keeps a summer arrival tradeable at the deadline.

Same harness, same seed, 3 seasons (commit 23ff4ec5):

| Measure | Before | After |
|---------|--------|-------|
| Headline expiring rentals (value >= 10) moved Feb/Mar | 3 | 6 |
| Same, sold October-January | 12 | 3 |
| Player-years traded 2+ times in one league year | 50 | 36 |
| Trades a season | 80 | 79 |
| Deadline-day trades (3 seasons) | 47 | 48 |
| Firsts moved (3 seasons) | 96 | 66 |
| Value ratio median | 0.97 | 0.95 |
| Flagged deals | 5 | 11 |

The flagged rise is mostly "lopsided X for nothing": contenders handing a
$3-6M middle player to a rebuilder with room (cap dumps, 8 > 13 deals), a
shape the real league has. One to watch: BUF (contending) sold an 85 goalie
at the deadline for two firsts and a prospect; it had three goalies, so the
goalie shape allowed it. The deadline-week price gap remains: in a traced
season 21 headline rentals were still on rosters 25 days out and most deadline
calls ended with the seller wanting a mid-round pick more and the buyer
wanting a late one back (no overlap). Widening that zone is a valuation
change (`marketFloor`, the contender rental multiplier) left for its own pass.

## User-side UX against FM and EHM

- **FM**: the AI's counter is a concrete package you can accept, and its
  "interest" line tells you before you offer whether a club wants the player.
  Ours now matches both: honest counters (1), near-miss counters (2), and the
  market read (3). FM also lets you ask a club "what would you want for him";
  ours has that already (`askFor`, the ask builder).
- **EHM**: blunt accept/reject with a reason, transfer list with interest
  shown as clubs enquiring. Our shopping round is the same idea; the desk now
  shows the count before you shop.
- Where we are behind both: no way to ask a partner to get his NTC player to
  waive (7); no visible "why" for the 1.85x gap beyond the counter itself (6).

## Second pass (2026-12-20, same day)

| Item | Commit | What changed |
|------|--------|--------------|
| Contender sold its starting goalie for picks on deadline day (BUF, 85) | 98e254c6 | Contenders never sell a key or core man in-season (veteran market, goalie market, cap dumps; re-checked when talks close). Harness rerun: "contender sells a top player at the deadline" 1 > 0, "star for futures" 2 > 0; 11 flags remain, 9 cap-dump giveaways of middle players and 2 rebuilders buying a veteran with term. |
| Fair-value gap unexplained (6) | 4769f348 | The desk's `whyLine`: they rate their man above market (keep premium by role), two pieces don't add up to one (consolidation), a man with no job on their roster. Words only. |
| NTC targets flat non-starters (7) | aa89f6e2 | "Ask his agent" on the other club's no-trade men; he decides from both clubs' direction, age, role, loyalty to his drafting club, mood; a yes clears the clause for a deal with us only. |
| "Rental" label/rationale on men with term (10) | c7d83994 | Rental, "for the run" and "expiring veteran" only for a man whose deal ends this season and who can walk; hot-rumour "expiring" lines likewise. |
| Stale proposals; acceptTrade skipped consequences (12) | ebf5b254 | proposeTrade answers at once when a piece has moved; accepting an offer or counter runs cqTradeDone (their own price never counts as a fleecing). |
| Career starts over the cap (11) | 5f4e3a64 | The imported data, not the generator: FLA $3.5M and TOR $1.8M over on real contracts. Day-one AGM note with the overage and options from the real books; an over-cap club can make money-out trades. |

## Leftovers pass (2026-12-21)

Measured with `src/engine/audit/marketLeftovers.harness.test.ts`, seeds 2029, 7 and 41, three seasons each.

- **Rentals.** The price zone was not the problem: the headline rentals never reached a negotiation. Most of them
  carry a no-trade clause, and the AI market skipped every man with one. Now a pending free agent on a club out of
  the race is asked near the deadline, and he answers with the same read his agent gives the GM (where each club is
  headed, his age, role, loyalty, mood; `Career.ntcMoveRead`): he waives for a contender and not for another
  non-contender. The seller also stops asking a keep premium for a man who walks in July (`onTheWayOut`). On the
  imported league, headline rentals (value 12+) on non-contenders a week out that were traded: 11 of 62 > 29 of 78.
  What they went for: the best defenceman and winger in the league, two 1sts each; top-six forwards a 1st and a
  2nd; a depth rental a late pick. That is the real deadline shape.
- **Cap dumps.** Priced by need (`dumpPrice`): the taker charges for the dead money and credits the player, a club
  over the ceiling may pay up to a high 1st, one with 5% of the cap open a mid-round pick at most, and a man worth
  more than his dead money brings a pick back. The deal is checked again when the talks close. Dumps that gave away a
  man worth a 5th or more: fictional 10 of 34 > 3 of 34, imported 21 of 41 > 14 of 29.

## What's left, ranked

Leftovers pass: 1 and 2 below are done (see above).

1. Deadline price zone for headline rentals: seller wants a pick more,
   buyer a pick less (valuation: `marketFloor`, the contender rental
   multiplier). Deliberately left for its own pass.
2. Cap-dump giveaways: contenders handing a $3-6M middle player to a club
   with room for nothing is most of the remaining flags. Plausible, but the
   volume (13-15 in three seasons) may be high.
3. Arbitrage (8): small; re-measure once the price zone moves.
4. May-dated draft swaps (13): cosmetic.
