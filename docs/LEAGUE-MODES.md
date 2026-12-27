# League modes: fantasy draft, custom rules, promotion and relegation

Design, 2026-12-27. All of it is chosen before a career starts, on **Rules and modes** (from New Career). A career
that touches none of it plays exactly as before: same seed, same season.

## 1. What a save keeps

All fields sit on `League`, are optional, and are absent in an ordinary career, so old saves load unchanged.

| Field | What |
|---|---|
| `careerRules` | the rules picked, only those that differ from the real ones (`src/data/careerRules.ts`) |
| `fantasyDraft` | year, settings, the picks made on the clock, the clubs by what they drafted, first-rounders that changed hands |
| `tiers` | promotion and relegation: each club's division, how many move, the movements so far |

Settings that many files read (points for a win, roster limit, deadline share and so on) follow the pattern already used
for draft rounds and season length: a small module holds the installed value, and `Career.refreshMatchDays` installs it
from the save on every start and load. Nothing keeps a second copy.

## 2. Fantasy draft

`src/engine/league/fantasyDraft.ts` works on the league data **before** `new Career`. Scouting, the room, preseason
odds and the owner's mandate are built from rosters in the constructor, so they fit the drafted club without any
correction afterwards.

- **Pool:** every man on a big club or its farm; the unsigned draft picks and next summer's first-rounders if chosen.
- **Order:** a snake. The GM's slot is random, first or last.
- **What a club wants:** worth over the man anyone could have for nothing at the position, summed over a horizon that
  fits its plan (win now, balanced, youth), times where he would play on its chart, less what his contract costs over
  a fair wage. A fair wage is the league's own salary list dealt out by worth, so there is no second salary curve.
- **Legal by construction:** a pick is refused if it leaves too little money or too few places for 12 forwards, 6
  defencemen and 2 goalies inside 23 men. After the rounds on the clock the staffs fill the rest by the same rules,
  then the farms, on farm money. The men left over are free agents on July 1.
- **Contracts:** kept as they are, or written again with the best man the best paid and an average club at 88% of the
  cap. A no-trade clause stays with the man, but his list of clubs goes.
- **Afterwards:** the summer starts as usual with nobody to re-sign. Mail on day one says who went first and how the
  papers rank the clubs, and the first season's end looks back at it.
- **Repeatable:** same league, club, settings and picks give the same draft (its own seed stream).

## 3. Custom rules

Only rules that every reader honours: both sims, the AI clubs, the screens and the rollover. The full list with what
each changes is in `docs/WORKSHOP.md` §8.

Left out: ties (a game has no way to end level), a hard cap switched off entirely (every salary, budget and trade
value is indexed to the ceiling, so "no cap" is a very high ceiling with the economy still read off the real one),
and rules that only the texts would know about.

## 4. Promotion and relegation

The farm clubs belong to their parents and the European leagues have no money model, so neither can feed the big
league. The sound way is to **split the 32 clubs into two divisions of 16**.

- **Start:** the 16 strongest clubs are Division One. The two divisions take the places of the two conferences, which
  is what schedules, standings, wild cards and brackets already group by.
- **Season:** the schedule is weighted by group as today, so most games are inside a division.
- **Playoffs:** each division plays its own bracket. Division One's winner takes the championship; Division Two's
  final is for the second-tier title.
- **Moves:** the bottom three of Division One go down and the top three of Division Two come up, at the rollover,
  before next season's schedule is made.
- **Money and people:** Division Two clubs draw less at the gate and get a smaller owner budget; the ceiling is the
  same. The board's bar is read against the club's own division. Fans, the room and the owner react to going up or down.

**What assumes 32 clubs in one league or the real calendar** (and so has to be checked before this is offered openly):
the bracket's four rounds to one Cup, playoff odds, clinching and elimination, the draft lottery (the 16 that miss),
awards and all-league votes, history and records by conference, travel (a division spans the map), the texts that name
a conference or a wild card, and the All-Star and outdoor events.

**Buying players for money** is a separate piece of work. The cap league has no transfer market: contracts move by
trade, and a club's cash and its cap room are different things. It would need a cash balance per club that can run
out, a price for a contract (the trade currency times remaining term, bid up by interest), clubs that must sell after
relegation, windows, the player's consent, a share for the club that raised him, and an AI that never sells its core
for cash it can't use. It fits a league with no cap and promotion, not the ordinary career.
