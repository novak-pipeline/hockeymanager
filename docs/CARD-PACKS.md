# Card packs

Hockey card packs: a rare reward for things the career did. Earn a pack, open it, keep the cards in a
binder. Built 2026-12-15 (first complete version); round two the same day: rare finishes, true Rookie Cards,
legends, the All Careers binder. 27 December: book value by career, curated sets, a new wrapper and opening,
front page.

## Rules (owner, settled)

- Packs are earned, never bought. No money, selling, trading, auctions, online, grinding or failed pulls.
- Five cards: four from everyone in the league (clubs, farms, held prospects) and at least one from your
  own organisation. Stars are only slightly likelier (Gold ×1.3, Diamond ×1.6); a farmhand is drawn at
  0.45 and a prospect playing elsewhere at 0.25 of a club man's weight. Every pack holds at least one
  card better than Bronze. The best card is always turned last.
- Tier (Bronze, Silver, Gold, Diamond) is the player's level that season: his rank by rating among the
  league's men at his position (`TIER_CUTS`, per 32 clubs). It is printed and never changes.
- No player twice for the same season in pack draws, with one exception: a man carded on the farm can still get
  his Rookie Card when he comes up. The earned specials below are separate prints, so a
  man can have a league card and an award foil from one season.
- Book value is the only thing that moves. It has no unit and buys nothing.
- Autopilot earns packs like anyone, never opens one and loses nothing. Sealed packs keep.

## What earns a pack (`cardDesk.ts`)

| Pack | Trigger | Inside |
|---|---|---|
| Opening Night | the first game you manage (an older save gets one to start the binder) | league + yours |
| Milestone (max 3 a season) | an Office collectible: milestone puck, record, division title, best record, long run, an early pick's first goal | the man who did it |
| Office Challenge | a challenge finished (several on one day = one pack) | the man it was about |
| Playoff | each series won | heroes of both benches |
| Champions | the Cup | your best of the spring, and the 1-of-1 |
| Awards Night | an award for one of yours | his foil |
| Draft Class | the draft is over | up to three of your picks, the top of the class |
| Year in Review | Season Wrapped is written | two award winners or scoring leaders |
| Legends | a number retired; one of your former players goes into the Hall; some missions | three legends, the man it was earned for first; one is signed |
| Collector | some missions, a set of three or four men | league + yours |
| Reserve | a curated set of five men or more | two men of the set if they still play; one of the five has a rare finish for certain |

Specials: **debut** Rookie Card (your pick's first game in the league), **award foil**, **1 of 1** (the goal that
won your Cup, read from the game's own goal events), **signed** legends, and a signed card of your top pick
for finishing a draft class. A special goes into the next pack earned (two at most per pack).

**Missions** (`cardMissions.ts`): one of each tier, a full lineup in your colours, a card from every club,
every player of each draft class of yours, ten men of a title roster, every 50-goal scorer and every rookie
of the year since you took the job. Any edition counts. The printer leans toward men a mission still needs. **Year by
year**: four different seasons of one man earn his signed card, so a second and a third card of him have a use.

## Curated sets (`cardSets.ts`)

Named men out of what really happened, written down once in the summer and never changed. Up to eight a summer
(`SETS_PER_SUMMER`): the champions (three forwards, two defencemen, the goalie), three positional leader sets, the award winners, the best
rookies, your own top line and the first five picks of the draft. A list needs at least three names. One more opens with every club you run: men from its record book beside its best today. A career
that never had sets starts with its last two closed seasons. Your own Cup team, draft classes, 50-goal men and rookie
winners are shown beside them; those were missions before.

- **Always completable.** `reachOf` says how each missing man can still come: in the league, on a farm, in junior, as a
  legend, or, once he has left the league, as a **late printing** from the set's own season (his line, club, age and
  level of that year). A man nobody can print any more is not needed. The pocket shows the reason in words,
  and says nothing about packs that are still sealed.
- **The chase.** The GM picks one set. A pack with room then puts in one of its missing men 3 times in 4, and a second
  half as often, in place of league cards (`CHASE_ODDS`); with none picked, 3 in 10 for the set nearest its end. The place has its own seed, and
  packs already earned do not change.
- **Pay.** Two set packs a season at most (`SET_PACKS_PER_SEASON`); others wait in `CardState.due` for the next season.

## Front page, and a card then and now

Six cards of the GM's choice stand above the grid (`CardState.showcase`). Up close, a card from an earlier season shows
the man the day it was printed beside today, your other cards of him, and a one of one tells its own story.

## Finishes

Luck, rolled per card when it is printed, separate from tier: a Bronze farmhand can come in gold foil and is still
Bronze. Never upgraded, and the same on every reload (seed = career seed + pack key + player + print + season).

| Finish | Odds per card | About | Numbered | Looks like |
|---|---|---|---|---|
| Holo | 1 in 24 | one pack in 5 | no | the whole spectrum, etched with skate cuts; a fan of colour swings round the light |
| Cracked ice | 1 in 75 | one pack in 15 | /99 | a sheet broken into shards, six groups that catch the light at different angles |
| Gold foil | 1 in 200 | one pack in 40 | /25 | brushed gold with one glint running along it |
| One of one | 1 in 1,500 | one pack in 300 | 1/1 | black steel turned on a lathe, red fire in the grooves |

Any finish: 1 card in 16, so about one pack in 4. The goal that wins your Cup is always a one of one; that one is
earned, not rolled. Book value: ×2, ×3.5, ×6, ×10.

**The front.** Every card but a legend has the first front (15 December): white board, club ice in the window, the blue line with the
name, a puck with his position. Max liked it more than the frames of round two, so there is one front and what differs
is printed on it. A legend keeps the vintage one, also Max's choice (28 December):

- The metal edge and the word at the foot are the tier. Only a one of one breaks that: black board, red edge.
- A finish fills the window behind the man and shows faintly through the board. Its number stands at the foot.
- Chips in the top corner say what kind of card it is: red for a rookie (`RC` when there are others beside it), blue for
  the playoffs, gold for an award, dark for a signed card, and the finish in its own colours.
- A legend (`LegendFront`) is brown old stock with an arched window, the man in sepia, a seal for the Hall and a retired
  number at the foot. A finish shows on its edge and, softly, behind him.
- The rainbow of a Diamond, an award and a signed card is in the window, behind the man, never across his face.
- A surname is sized to the line by its measured width (`cardFit.ts`).

The backs are those of round two.

In the opening each finish has its own tell while the card is face down: the spectrum runs round a Holo's edge, the
cover cracks in three blows, it is gilded from the bottom up, or the lights go out and something red beats behind it.
With reduced motion there are no tells, no drift and no tilt.

**The opening.** Pull along the top edge to tear the foil, or click and it tears itself: light comes out, the five cards
slide up out of the wrapper and fan out. A Gold or better climbs a ladder from Silver, one step at a time, and a rare
finish goes past the top of it to its tell. A Diamond, a rare finish or an earned one of one has his name across the
sheet and a ring off the ice. Each card says which set it fills. With reduced motion the pack simply opens.

**The wrapper** (`PackWrapper.tsx`) is crimped foil: one crease texture drawn once, the stock and the emblem by kind of
pack, the club's crest and colours. `--tear` (0 to 1) runs along the strip.

**Cost.** Finishes are CSS layers hung off one light (`--lx`, `--ly`); textures are drawn on a canvas once. Only a
card up close or on the opening stage drifts on its own, and a thumbnail moves when hovered. A page of 60 cards that
are ALL finished scrolls at about 40 fps that way and at 3 if they all drift, so never set `live` on a grid.

## Rookie Cards

A card is a Rookie Card (`Card.rc`) when it is printed in the man's first season in the league, whichever pack it
comes from, or is his draft-day card. It has the red chip on the front, and the draft line and his rookie season on the back
(filled in as he plays, final at the season's end). His standing counts 1.6 times on it, so it moves further with his
career than any other print of the same finish, the one of one aside.

Who is a rookie (`isRookieSeason`) goes by evidence only:

- a game in the league in an earlier season, in the save or in the database: never;
- drafted since the save began: yes;
- **the save's first season**: only what the database recorded counts. The real-roster mod has no 2025–26 rows, so a
  clean sheet proves nothing there and the man gets no RC (only that summer's draftees do). In a new fictional league
  nobody has a record: men of 20 or younger count, and the league's own rookie of the year;
- later: the save has watched him from the start, so a clean sheet is proof.

A database can carry a junior club's draft at 16 as a man's draft. The card leaves that out.

## Legends

`cardWorld.ts` builds them from the career's records: retired numbers of every club, retired legends and icons from
the clubs' history, Hall of Fame players, and the record book's retired greats (in the Hall, 800 points or 300 wins).
Nobody still playing is on the list. The card wears his best-known club: where he played most, else the club that
retired his number, else the record book's. Career totals, his line with that club, years, Cups, awards, captaincy
and franchise records go on it when the records have them.

Imported record books write 0 for "nobody counted" and 1900 for "unknown year". Those are left blank, never printed as
facts. Where the league's book and the club's split the same points differently, the card uses the club's.

Earned in a Legends pack; otherwise one ordinary pack in 16 has one among its league cards. Each legend is printed once.

## All Careers

`<userData>/card-collection.json` holds every card pulled in any career, gzip, written like a save (tmp + rename). It
is beside `saves/`, never in it. No save is read or written for it, deleting a save keeps its cards, and it has no
effect on any career.

- A career is `seed + league name`, the same on every save of it. A card is filed once, by its key (player, season,
  print) **and** by its slot (which card of which earned pack). Reloading adds nothing; going back and playing a
  season over cannot fill the same pack again. **The first card filed in a slot stays**, so after a replay the career's
  own binder can hold a card All Careers does not.
- Filed when a career is loaded, a pack is opened, the career autosaves and the tab is opened. Values follow the loaded
  career and stay at the last known value otherwise; each card also keeps the most it was ever worth.
- The last copy that read back clean is `card-collection.bak.json`. A damaged file is set aside as
  `card-collection.damaged.json` and the backup is used.

## Portraits and backs

A portrait is painted at the size the card needs (192 to 768 px wide, so a 1,000 px picture is not wasted), in the sweater
of the club on the card. A studio photo on a plain backdrop is cut off it first (`cutBackdrop`, `src/render2d/faces/backdrop.ts`):
the backdrop is read off the edges and followed inward, so the ice, the number and the foil stay visible behind him.
There is always a little air over his hair. A cut-out picture (mod facepacks) stands in the window as it is; a photo with
a real background fills it. A player with no photo is a drawn figure in shadow in his club's colours (`DrawnPlayer.tsx`),
a legend his number on a banner (`LegendBanner.tsx`).
The scouting line on the back is the club's own read (1–20 as the profile shows it, fog of war included): his
best traits at 15 or more and the hole in his game at 7 or less, else his role.

## Book value

`(tier floor + standing) × print multiplier × finish multiplier × age of the edition` (`cardValue`). Standing
(`cardWorld.ts`) is public and has two halves:

- **What he has done** (`bankedStature`): games, points and goals, wins and shutouts for a goalie, Cups, playoff MVPs,
  awards, round career numbers, the Hall. Seasons the database brought with it count like seasons played here. It only
  grows. Age, a bad year and retirement cannot touch it, and retirement (+20%) and the Hall lift it.
- **What he is today**: rank by level and this season's scoring rate (last season's until 20 games).

His cards go by the higher of the two, so a prospect's price is mostly promise and a veteran's is mostly record. A
regular (300 games, 150 for a goalie, or the Hall) also keeps the best standing a card of his ever had (`Card.peak`): it
never comes down. Someone who never got that far can settle when the promise fades. Potential is never read, so a value
cannot give away a hidden rating.

Binders from before 27 December 2026 are priced again once, on load (`repriceCards`): the printed price stays, the last
mark becomes today's value, so the correction is not shown as a rise and sends no mail.
A mark is written once a summer; the trend is today against the last mark. A card that has doubled and
gained 45 or more gets a mail: two a season at most, never the same card two years running. Checked when
the awards are in and every 28 days of the season.

## Guarantees

- **Sealed means sealed.** A pack's cards are printed when it is earned, from `career seed + pack key`, and
  stored. Reloading cannot re-roll it.
- **No effect on the sim.** Nothing here reads or advances a sim RNG stream. `cardPacks.career.test.ts` plays
  a season with packs on and off and compares the whole save field by field. Card mail has its own ids.
- **Save:** `CareerSnapshot.cards` (optional). An older save opens with an empty binder.

## Where things live

| Piece | File |
|---|---|
| State, printing, value, callouts | `src/engine/career/cardPacks.ts` |
| Career → what the printer reads | `src/engine/career/cardWorld.ts` |
| Triggers, the binder view, the All Careers report | `src/engine/career/cardDesk.ts` |
| All Careers: rules and merge (pure) / file / renderer side / tab | `src/domain/cardCollection.ts` / `src/main/cardCollection.ts` / `src/renderer/lib/cardCollection.ts` / `AllCareers.tsx` |
| Missions / curated sets, the chase | `src/engine/career/cardMissions.ts` / `cardSets.ts` |
| Text | `src/engine/story/cardCopy.ts` |
| Hooks | `career.ts`, "Card packs" section: `cardsDay`, season end, `cardsYearClose` |
| Protocol | `getCards`, `openCardPack`, `markCardsSeen`, `chaseCardSet`, `setCardShowcase`, `getCardReport` → `cards`, `cardPack`, `cardReport`; `window.hockey.cards`; `DashboardView.cardPacks` |
| Card and cover / wrapper | `src/renderer/components/cards/GameCard.tsx`, `cards.css` / `PackWrapper.tsx`, `wrapper.css` |
| Finishes | `CardFinish.tsx` (layers), `finish.css` (light and looks), `finishArt.ts` (textures) |
| **Portrait slot** | `src/renderer/components/cards/CardPortrait.tsx`: the portrait, cut out and in his sweater, else `DrawnPlayer.tsx` or `LegendBanner.tsx` |
| Opening | `PackOpening.tsx`, `packs.css`; `useCardUi().openPack(pack)` from anywhere |
| Binder | `CardBinder.tsx`, `CardSets.tsx` (album pages), `binder.css`: the Card Binder screen, and a sheet over the Office (it took over the archive binder, now a tab) |
| Sound | `src/renderer/lib/cardSounds.ts`: the pack's own tear, flip and reveal, crowd and horn for the big ones, at the match volume settings (docs/SOUNDS.md) |

## Tools

- `CARD_COUNTS=<out.txt> npx vitest run src/engine/career/cardPacks.harness.test.ts`: packs per season, tier
  mix, values and mail over several careers. `CARD_SAVE=<dir>` also writes a save for the capture,
  `CARD_STACK=12` strengthens the club in the playoffs to see a Cup year, `CARD_OPEN=1 CARD_CHASE=1` opens
  everything each summer, chases a set and prints how far each one is.
- `node scripts/dev/cards-snap.mjs --userdata=<dir> --out=<dir> [--clip] [--theme=Champions] [--office] [--reduced]`:
  opens a pack in the built app, browses the binder, saves, loads and compares.
- `node scripts/dev/pack-film.mjs --out=<dir> --shots=wraps,binder,3,holo,prism,gold,one,cup [--theme=set] [--clip] [--reduced]`:
  the wrappers, the binder and the opening with made-up cards, silent, no save or build needed.
- `node scripts/dev/card-sheet.mjs --out=<dir> --views=finishes,prints,names,rookie,legend,backs,portraits,grid [--fps]`: made-up cards
  side by side, for judging a look without a save.
- `node scripts/dev/card-finishes-snap.mjs --userdata=<dir> --out=<dir> --names="Save A,Save B" [--clip]`: finishes, Rookie
  Cards, legends, the opening and All Careers in the built app, over several saves.

## Album and club missions, 30 December

The binder opens on three close pages, the club board and the chapter shelf. Pockets with a plus show examples.
A page needs different players. A different season of the same player helps the returners page and earns a stamp.
Only printed facts count. Pages with too few distinct candidates disappear. Completed pages keep their printed evidence.
The desk builds the page index on a binder request or settlement. A game day uses a smaller ownership index and the box score.

The short, medium and long slots pay 3, 6 and 24 stamps. One swap starts a seven-day wait across all slots.
Club and season changes reset the board. The board replaces stale goals after 7, 22 or 65 games.
Page steps add 1, 2 or 3 stamps. A full chapter has a gold page. Every 24 stamps seals a Collector pack with a
new player if the pool still has one. Old binders receive at most 120 stamps for pages they already filled.
Sealed packs stay sealed on autopilot. The finish roll and its odds are unchanged.

### Controlled economy check

Targets set before tuning were 16 to 24 packs a season on average, progress in most playing weeks, about half
the pages after ten seasons and under 80% for each seed. The first pass at 12 stamps averaged 33.7 packs.
The table uses 24. Set CARD_PAIR to a fresh output path and run cardPacks.harness.test.ts alone.
Each seed uses 820 quick games on a fixed fictional roster, seven scheduled packs a season, immediate opening
and the existing collection payouts on both sides. The baseline disables the board, page and repeat payouts.
The baseline percentage scores those cards against the new pages for comparison. This isolates the rewards.
It does not simulate roster turnover, postseason bonuses, new summer lists or an evolving career.

| Seed | Packs/year before → after | Weeks with a completion / 270 | Pages after ten years | Repeat players / cards after | Random finishes / pack before → after |
|---|---|---|---|---|---|
| 4242 | 7.7 → 17.6 | 7 → 232 | 77/260 → 155/262 | 284/880 | 0.260 → 0.278 |
| 4249 | 7.9 → 19.2 | 9 → 234 | 82/261 → 169/263 | 339/960 | 0.215 → 0.271 |
| 4257 | 7.7 → 18.8 | 5 → 237 | 70/259 → 155/262 | 310/940 | 0.208 → 0.255 |

Across the three seeds, 7.8 → 18.5 packs per season and 21 → 703 of 810 playing weeks.
The measured finish frequency rose from 53/233 to 149/556. The printer uses the same independent per-card roll.

### Performance

CARD_COST runs nine samples with 1,500 cards. Median elapsed time per game day for the measured path
went from 0.0003 ms (find the game) to 0.5851 ms (also track the club, build the desk when due and seal rewards).
The median getCardsView call took 46.96 ms. This measures engine work, excluding IPC, rendering and hockey simulation.
A first run during concurrent checks measured 8.11 ms and 539 ms respectively. The figures above are the isolated rerun.
