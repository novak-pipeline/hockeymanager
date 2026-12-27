# VALUE — one number for every trade surface

Owner, 2026-12-20: *"value determination needs to be a lot better ... as a whole for everything."*
A 27-year-old winger on 32 points in 46 games in the top six read "Depth"; future 1sts read
"Roster player"; a backup goalie the partner could not give up read as a price gap.

This is the model. Code: `src/engine/league/trades.ts` (value, tiers, picks),
`src/engine/league/productionValue.ts` (the stat-sheet read), `src/engine/league/tradeRead.ts`
(the words). One value feeds every surface: tier words on every list, the Deal Balance, the
market heat (HOT/QUIET/COLD), each club's book (the lens), AI offers and asks, AGM verdicts.

## 1. The shape

`playerValue = onIce − contractBurden`, on the Perri pick scale (#1 pick = 100, #16 ≈ 28,
#32 ≈ 20). A club's own price is the lens on top (`clubPlayerValue`: posture, depth, needs,
cap room, the date), applied to both sides of a deal.

`onIce = base(effective overall) × position × age(horizon) × bargain × rental × rights × injury × morale`

## 2. Production (new)

The ratings say what a man is; the box score says what he has shown. `effectiveOverall` pulls
the ratings read (the scouts' fogged read for another club's man) toward a **production
overall**:

- **Skaters**: points per 82 over this season plus last season at 0.6 weight. Ranked among the
  league's regulars at his position (F or D, 25+ effective games), and read off the rating of the
  regular at the same rank. A league that scores less reads the same.
- **Goalies**: save rate on the same blend, ranked among goalies with 400+ shots against; their
  games count 0.6 (a goalie season is noisier).
- **Role**: the coach's minutes are evidence. First-line minutes +1.5, top six +1, top pair +1.5,
  top four +0.8, bottom of the depth chart −1; a power-play unit +0.7; the kill +0.4.
- **Sample size**: weight = 0.62 × games / (games + 30). Ten games move him a sixth of the way;
  a full season with last year behind it about half. Never more than 8 overall points either way.

## 3. Age, contract, rentals, picks

- **Age**: the curve stays steep past 33 (a 37-year-old is about a quarter of himself at 27).
  That was the owner's call on 2026-11-06 and the tests hold it. What keeps a productive veteran
  honest is the stat-sheet read above, not a softer curve.
- **Rental**: ×0.72 (was 0.65). Real deadline price of a top-six rental winger: about a late 1st.
- **Picks**: Perri curve, late rounds discounted against players, ×0.82 per year out (unchanged).
  A pick's value was never the problem; its word was. A 1st now says where it lands.

## 4. Tier words

| floor | word | prospect word | pick word |
|---|---|---|---|
| 110 | Franchise | Generational prospect | by slot: Top-five pick, Early 1st (≤12), Mid 1st (≤22), Late 1st |
| 58 | Star | Elite prospect | Early 2nd / Late 2nd |
| 34 | Top-line | Blue-chip prospect | 3rd-rounder |
| 18 | Core piece | Top prospect | Late-round pick |
| 10 | Roster player | Prospect | |
| 5 | Depth | Long shot | |

A prospect is 23 or younger (goalies 25) with fewer than 60 NHL games: he is priced on what he
becomes and the word says so. A pick says where it lands, never a player word.

## 5. Deal-breakers are not prices

When a rule ends the deal as built — their cap, our cap, a position left empty, a no-trade
clause, a man just signed, a contender's core, a cornerstone, a package with no quality at the
front — the Deal Balance headline names the rule ("Minnesota Wild would be over the cap. They need
$1.4M cleared before this works.") and the bar is drawn as blocked. The price read moves
underneath as "Price aside: …". The red SHORT bar appears only when price is the obstacle.
Both clubs' cap space now and after the deal sit at the top of the panel.

## 6. Sanity table

Imported league, seed 2029, the GM at Vancouver, read 25 days before the deadline
(`VM_RUN=1 src/engine/audit/valueMarket.harness.test.ts`). Before = the code at f1718245.
Stats are from each run's own season, so the same man can differ a little between columns.

| case | man | age | GP / pts | before | after |
|---|---|---|---|---|---|
| productive top-six rental winger (median such) | Goncalves | 25 | 43 / 29, 1 yr | 17.6 Roster player | **25.6 Core piece** |
| productive top-six rental winger (lowest-rated such) | O'Connor (67 ovr) | 28 | 42 / 28, 1 yr | 7.6 Depth | 6.8 Depth |
| 25-year-old top-six winger on a cheap deal | Podkolzin | 25 | 47 / 40 | 23.0 Core piece | **37.1 Top-line** |
| star, 39, expiring | Crosby (85) | 39 | 47 / 35 | 12.1 Depth | 11.5 Roster player |
| oldest regular | Ovechkin | 41 | 47 / 27 | 1.7 Fringe | 2.2 Fringe |
| best 18-year-old | Hermansson (66) | 18 | junior | 20.2 Roster player | **17.9 Prospect** |
| median backup goalie | Kuemper | 36 | 11 GP, .917 | 2.5 Fringe | 2.8 Fringe |
| median fourth-liner | Gatcomb | 27 | 44 / 7 | 2.3 Fringe | 2.7 Fringe |
| best player | Suzuki (94) | 27 | 43 / 61 | 564 Franchise | 523 Franchise |
| a contender's 1st, one to three drafts out | | | | 22.9 / 18.8 / 15.4: Core piece, Roster player, Roster player | **Late 1st** each |
| a bottom club's 1st | | | | Core piece / Roster player | **Top-five pick** |
| 2nds | | | | Roster player / Depth | **Early 2nd / Late 2nd** |

Read: the productive winger the owner named now prices at Core piece or better; a 1st never
reads as a player tier; an 18-year-old reads as a prospect, not a roster man. The two oldest
stars stay where the age curve puts them: Crosby at 39 with a point-a-game-ish season is a
Roster player rental (the owner's "Fringe" at 41 was this curve plus no production read; at
41 he reads Depth to Roster player depending on his season), Ovechkin at 41 on 27 points is
Fringe. A low-rated man producing on a good line moves a little (O'Connor +3 overall), not
into a new tier: the shift is weighted by games and capped.

## 7. Measurements

All on the imported league, seed 2029, at low priority. Before = f1718245, after = this branch.

**Calls to the GM** (one season, `valueMarket.harness`, the GM at Vancouver, two NHL depth
forwards and two farm prospects listed on opening night):

| | before | after |
|---|---|---|
| calls in the season | 21 | 34 |
| about a listed NHL man | 0 | 2 |
| about a listed farm man | 0 (farm could not be called about) | 25 |
| about unlisted depth / roster men | 5 / 13 | 2 / 2 |
| about core men | 3 | 3 |

A listed man now draws the calls a needy club would have made about someone else; a club
that rang about him does not ring again for three weeks. The farm men were the owner's ask
("i have no way of shopping them"). Offers on small values often land 1.1-1.5x the market
number: the smallest thing a club can add is a late pick, which is a big share of a value of 2.

**League market** (3 autopilot seasons, `AP_RUN=1 AP_SEASONS=3`):

| | before | after | NHL band |
|---|---|---|---|
| trades a season | 83.3 | 96.3 | 70-130 |
| deadline day a season | 15.3 | 23.0 | 15-35 (real: about 16-24 lately) |
| in-season / offseason | 30.7 / 37.3 | 35.7 / 37.7 | |
| rentals (3 seasons) | 23 | 35 | |
| median AI payroll | 87.6% | 91.8% | 85-98% |
| critical issues | 0 | 0 | 0 |

One-season harness, deadline day alone: 9 before, 17 after the settle rule; the empty
attempts are mostly a buyer a mid-round pick short, which still ends the talk.
Points SD (16.9 to 17.9) and clubs under the floor (2.7 to 2.0) were out of band before
and stay out; neither is a trade lever.

**Prices against real deals.** K:\nhl-data holds stats and aging curves, not trades, so
the check is against well-known deadline shapes, not a table: a 29-year-old top-six rental
winger (76) went for a 2nd and a 4th, a 35-year-old 84 centre rental for two 2nds, depth
rentals for a 5th-7th. Real deadline prices run a little higher at the top (a late 1st for a
top-six rental is common), about right for depth. The AI-AI median price ratio is 0.93-0.95
(fair is 1.0).

Open: market heat counts the clubs that would bid at all, so a cheap man with many small
bids can read HOT next to a low tier; picks in the harness table are valued without the
original club's rank (the game passes it).

## Bad contracts and kept salary (2026-12-23)

Max: "its nearly impossible to get rid of a player deemed bad contract even if they're a good player", and "do we have
the option to negotiate keeping salary in trades?"

**What was wrong.** `contractBurden` priced a deal as if the market never moved and counted every overpaid dollar in
full, so $1.5M a year too much outweighed a first-line winger of 26 (his net value was -14).

**The burden now.** The market rises 3.5% a season under the deal (`BURDEN_MARKET_GROWTH`), and dead money past what a
useful man is worth on the ice counts half (`USEFUL_WORTH`), fading back to full for a man nobody would dress.

| Players with negative trade value | Before | Now |
|---|---|---|
| Real-name import: top sixth / next third / bottom half | 0% / 9% / 25% | 0% / 7% / 23% |
| Fictional league: top sixth / next third / bottom half | 0% / 1% / 6% | 0% / 0% / 3% |

The contracts everyone calls bad still are. Selling one now has a way out: keep part of the salary.

**Kept salary.** `TradeProposal.retain` and `StoredTradeOffer.retain` hold dollars a year by player id; the club sending
the man pays them until the contract ends. NHL rules: half the cap hit at most, three contracts a club, twice on one
contract (`maxKept`, `MAX_RETAIN_*`). Not on farm men or deals that have run out.

- Everything prices a man at what his club really pays (`netHit`), so a man already at half price is worth more.
- Keeping salary costs a rival `retentionCost`: at least what a year of the relief sells for, more for each season left.
  Nobody can buy cheap relief from one club and sell it dear to the next.
- A rival who likes the man and not the contract, or whose cap is full, asks for the least we would have to keep for him
  to say yes (`keptAsk`: 15, 25, 35 or 50%), as a real counter-offer.
- Shopping a man nobody will take whole asks the league again at 25% and then 50% kept.

Measured with `retention.harness.test.ts`: a 36-year-old at $9.9M for five more years, offered to 31 clubs for a
fourth-round pick, is refused by all of them at full price; with half kept 21 say yes, but only 15 would give a second.

**Needs.** A rebuilding club's "young" player need now reaches 26 (`YOUNG_NEED_MAX_AGE`), and when the only thing wrong
with a man is his age the assistant GM says so instead of "it does not touch their need".

League trades a year, before and after (same leagues, first season): fictional 2029 123 -> 134, fictional 77 125 -> 126
(target 70 to 130, so the made-up league sits at the top of it); import 2029 made 109.

## Young, signed and already good (2026-12-27)

Max, on deadline day: "trade value on stuff like this seems iffy". A contender sent a 22-year-old shutdown defenceman
(overall 75, five years left on a fair deal) and its 1st for two months of a 28-year-old centre having a poor year. The
defenceman was priced at 14.7, under his own club's 1st (18.3).

**What was wrong, measured on that league**

1. *Defencemen were read on points alone.* Among defencemen rated 72 or better, the quarter who attack most were read
   1.3 points over their ratings and the quarter who defend most 1.2 under. Two and a half points of overall is about
   45% in price. Forwards show no such tilt (the most defensive quarter reads 0.9 over), nor do goalies.
2. *Years of control added nothing.* A fair deal for five years at 22 was priced like the same deal at 29.
3. *Salary could be anybody.* To fit a rental under the cap the market sent back the cheapest man whose cap hit covered
   the gap, and once he was in the deal the club still owed the seller a real piece: hence the 1st on top.

**The model now**

- A defenceman is read twice (`productionValue.ts`): his points, and his defending (kill time, minutes, goals for and
  against next to his club's average). The kind of defenceman he is sets the shares. The better read counts, so a
  puck-mover is never dragged under his points.
- `controlShare` (`trades.ts`): seasons up to age 27 still in hand add up to 40% to an everyday player's worth, a signed
  season in full and a restricted one a quarter. It fades for an overpaid deal, for a man who is not a regular yet, and
  for a franchise price. Skaters only. An everyday player under 23 no longer takes the kid's discount on what he already is.
- `isYoungRegular`: 25 or under, a lineup job, two years or more left. The league market never uses him as the salary
  in a deal, and never sends him for a pending free agent.
- The seller's line on deadline day says so when a young regular or a 1st came back.

**Measured.** The defenceman above goes from 14.7 to 22.1, and his club now turns that deal down. All positive values on
that league add up to 3% more (defencemen 5%, wingers 2%, centres 3%, goalies 0%); stars over 88, men of 30 or more and
pending free agents have a median change of 0%. One season of the fictional league per seed, old code to new:

| seed | trades | with a 1st | rentals, deadline week | median lighter side / heavier side |
|---|---|---|---|---|
| 2029 | 149 to 139 | 31 to 23 | 19 to 17 | 0.88 to 0.85 |
| 2030 | 134 to 124 | 25 to 23 | 13 to 15 | 0.85 to 0.87 |
| 2031 | 112 to 111 | 27 to 27 | 9 to 11 | 0.88 to 0.89 |

By age, the 3% is 77% men of 20 to 25, 8% teenagers, 11% men of 26 to 29 and 4% men of 30 or more (defencemen only, read on
their defending). With the rule below in the shared judge, season 2029 again has 139 trades, 23 with a 1st.

**The same rule for the GM.** `youngForRental` (`trades.ts`) is the one definition, and `evaluateProposal` applies it to
every club's answer, code `rental`. When a signed young regular leaves and a pending free agent is part of the return,
the pieces that last (signed men, prospects, picks) must cover 90% of him, unless they already meet the club's price
without the rental. With no pending free agent in the return it never applies, so a signed-for-signed deal is judged on
its price as before, and adding a rental to a deal never turns a yes into a no.

- The refusal names both men and what would change it. The counter (`rentalCounter`, `career.ts`) either asks for one
  more small piece that lasts, or keeps the young man and offers a prospect, a pick or a lesser regular. It is checked
  with the club's own answer, and what he offers stays under 95% of the market worth of what he gets. If his cap is the
  only wall he asks the GM to keep half the rental's salary.
- No club asks for the GM's signed young regular on top of its rental, or offers one of its own for his.
- The assistant GM warns when the GM is about to send one for a rental, whatever the price says.
