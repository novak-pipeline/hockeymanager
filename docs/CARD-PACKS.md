# Card packs

Hockey card packs: a rare reward for things the career did. Earn a pack, open it, keep the cards in a
binder. Built 2026-12-15 (first complete version).

## Rules (owner, settled)

- Packs are earned, never bought. No money, selling, trading, auctions, online, grinding or failed pulls.
- Five cards: four from everyone in the league (clubs, farms, held prospects) and at least one from your
  own organisation. Stars are only slightly likelier (Gold ×1.3, Diamond ×1.6); a farmhand is drawn at
  0.45 and a prospect playing elsewhere at 0.25 of a club man's weight. Every pack holds at least one
  card better than Bronze. The best card is always turned last.
- Tier (Bronze, Silver, Gold, Diamond) is the player's level that season: his rank by rating among the
  league's men at his position (`TIER_CUTS`, per 32 clubs). It is printed and never changes.
- No player twice for the same season in pack draws. The earned specials below are separate prints, so a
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
| Legends | a number retired; some missions | club history and the Hall, one of them signed |
| Collector | some missions | league + yours |

Specials: **rookie card** (your pick's first game in the league), **award foil**, **1 of 1** (the goal that
won your Cup, read from the game's own goal events), **signed** legends, and a signed card of your top pick
for finishing a draft class. A special goes into the next pack earned (two at most per pack).

**Missions** (`cardMissions.ts`): one of each tier, a full lineup in your colours, a card from every club,
every player of each draft class of yours, ten men of a title roster, every 50-goal scorer and every rookie
of the year since you took the job. Any edition counts. The printer leans toward men a mission still needs.

## Book value

`(tier floor + standing) × print multiplier × age of the edition` (`cardValue`). Standing (`cardWorld.ts`)
is public: rank by level, this season's scoring rate (last season's until 20 games), awards, round career
numbers, the Hall. Potential is never read, so a value cannot give away a hidden rating.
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
| Triggers and the binder view | `src/engine/career/cardDesk.ts` |
| Missions | `src/engine/career/cardMissions.ts` |
| Text | `src/engine/story/cardCopy.ts` |
| Hooks | `career.ts`, "Card packs" section: `cardsDay`, season end, `cardsYearClose` |
| Protocol | `getCards`, `openCardPack`, `markCardsSeen` → `cards`, `cardPack`; `DashboardView.cardPacks` |
| Card, cover, wrapper | `src/renderer/components/cards/GameCard.tsx`, `cards.css` |
| **Portrait slot** | `src/renderer/components/cards/CardPortrait.tsx`: mod face, else a drawn player. The face/jersey compositor replaces the body of `CardPortrait` |
| Opening | `PackOpening.tsx`, `packs.css`; `useCardUi().openPack(pack)` from anywhere |
| Binder | `CardBinder.tsx`, `binder.css`: the Card Binder screen, and a sheet over the Office (it took over the archive binder, now a tab) |
| Sound | `src/renderer/lib/cardSounds.ts`: existing match sounds at the match volume settings |

## Tools

- `CARD_COUNTS=<out.txt> npx vitest run src/engine/career/cardPacks.harness.test.ts`: packs per season, tier
  mix, values and mail over several careers. `CARD_SAVE=<dir>` also writes a save for the capture,
  `CARD_STACK=12` strengthens the club in the playoffs to see a Cup year.
- `node scripts/dev/cards-snap.mjs --userdata=<dir> --out=<dir> [--clip] [--theme=Champions] [--office] [--reduced]`:
  opens a pack in the built app, browses the binder, saves, loads and compares.
