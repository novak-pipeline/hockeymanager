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
- **Left midway:** the picks and the queue are kept (`src/renderer/lib/draftKeep.ts`) and the title screen offers the
  draft again. It is replayed on the same league; another version of the player database is refused with a message.

## 3. Custom rules

Only rules that every reader honours: both sims, the AI clubs, the screens and the rollover. The full list with what
each changes is in `docs/WORKSHOP.md` §8.

Left out: ties (a game has no way to end level), a hard cap switched off entirely (every salary, budget and trade
value is indexed to the ceiling, so "no cap" is a very high ceiling with the economy still read off the real one),
and rules that only the texts would know about.

## 4. Promotion and relegation (off unless chosen)

The farm clubs belong to their parents and the European leagues have no money model, so neither can feed the big
league. The sound way is to **split the 32 clubs into two divisions of 16** (`src/engine/league/tiers.ts`).

- **Start:** the 16 strongest clubs are Division One. The divisions take the places of the two conferences, which is
  what schedules, standings and brackets already group by. Most games are inside a division; clubs still meet the other.
- **Every rank is a place in the pyramid:** Division One is 1 to 16, Division Two 17 to 32, whatever the points say.
  Screens, mails and people say the place inside the division (`spokenRank`): 19th in the engine is "3rd in Division Two".
- **Playoffs:** the best eight of each division play down to a winner. Division One's wins the championship.
- **Moves:** the bottom three of Division One go down. The top two of Division Two come up, and its playoff winner
  with them (third place if he is up already). They move at the rollover, before the new schedule is made.
- **Money and people:** a Division Two club takes 75% of the gate, 80% of the sponsors, 60% of the broadcast money and
  85% of the owner's budget. The cap is the same. The board's bar is set inside the club's own division: go up, stay
  up, or make the playoffs. Fans, the room and free agents react to where the club plays.
- **Trophies and records:** Division One's. Division Two votes for its own MVP, top scorer and goaltender. A season in
  Division Two counts for a man's career marks and never for a season record. The archive keeps who won Division Two and
  who moved. A club's season row knows its division (`ClubSeasonRow.tier`), and the career table names it.
- **AI clubs:** a Division One club within reach of safety stops selling and looks for help; one cut adrift still sells.
  A Division Two club near the first two buys. In the summer a club that moved is measured against the division it is
  about to play in. An owner is quicker to change the coach of a club in the last three, and a relegation counts
  against coach and GM. The league-wide caps on changes stay, and every trade still has to pass the ordinary market.
- **The moments:** the day before the GM's last game when it still decides something; the last night (who is down, who
  is up, a page in the press, the owner's letter, the captain at the door); the night Division Two's playoffs are won;
  a slide in the season's look back.
- **Start:** the club picker shows each club's division and place in it. With a fantasy draft that is only known after it.

**Known limits:** the draft lottery takes the eight clubs of each division that missed the playoffs, Division Two's with
the best odds; travel spans the map; the farm league stays one league.

**Buying players for money** is a separate piece of work. The cap league has no transfer market: contracts move by
trade, and a club's cash and its cap room are different things. It would need a cash balance per club that can run
out, a price for a contract (the trade currency times remaining term, bid up by interest), clubs that must sell after
relegation, windows, the player's consent, a share for the club that raised him, and an AI that never sells its core
for cash it can't use. It fits a league with no cap and promotion, not the ordinary career.
