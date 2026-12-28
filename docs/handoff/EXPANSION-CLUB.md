# Expansion club: start a career as a brand new club

A way to start a career, chosen under Rules and modes. Off by default; a normal career never touches it.

## What the player does
1. Rules and modes, "Start a brand new club". It switches the fantasy draft and the two-division rule off (33 clubs fit neither).
2. Your new club (`ExpansionClubScreen.tsx`): eight ready ideas (`src/data/expansionClubs.ts`) or his own city, name, short
   form, division, colours, crest, sweater design and farm club. The uniform editor opens on the same sweaters.
3. The contract, then the expansion draft (`ExpansionDraftScreen.tsx`): one man from each club, side offers on the phone,
   the staff fills whatever he leaves.
   The draft is bookmarked from its first moment (`src/renderer/lib/draftKeep.ts`, the same single place the fantasy draft
   uses): the club's form, the seed, database, rules, contract answers, picks and deals. "Continue your draft" on the main
   menu builds the league again and does the same things on it. The board has a key; another board is refused and the GM
   can drop the bookmark. A bookmark that can't be read is taken away with one line saying so.
4. The game's own league: the draft lottery (third in the draw), combine, entry draft, July 1, camp, season. An imported
   database has held its June draft already, so there the career starts with development camp, and next June's lottery
   gives the place instead.
5. The owner gives a new club three seasons (his letter, the mandate, the rebuild plan). Fans start above average and
   forgive bad finishes by half in the first two years.

## The rules, from the 2017 and 2021 drafts (own words)
Sources: nhl.com/news/seattle-kraken-2021-nhl-expansion-draft-rules-same-as-vegas-golden-kni-302586918 and
en.wikipedia.org/wiki/2021_NHL_expansion_draft.

- Each club protects 7 forwards, 3 defencemen and 1 goalie, or 8 skaters and 1 goalie. Men with a no-move clause have to
  be protected. First and second-year pros and unsigned picks are exempt.
- Each club leaves open two forwards and a defenceman who played enough (40 games last season or 70 in two), and a goalie.
- The new club takes one man from every club: at least 14 F, 9 D and 3 G, costing 60 to 100% of the cap.
- Differences: every man open has a contract for next season (the real rule asks for 20), there is no window for pending
  free agents and no ban on buyouts, and the ceiling is the coming cap. When a club has more no-move men than places, the
  extra ones waive; the screen names them.

- Money: the 60 to 100% rule counts the whole list. A man on farm pay is listed and counted at next season's league
  minimum, which is what he costs with the big club. The screen also shows the first morning: 23 start with the big club,
  nine on the farm, where pay is off the cap (the game's rule for every club), so the room is larger than the list says.

## Where it lives
- `src/engine/league/expansion.ts`: the club and its farm, protection, side offers, the staff's list, the draft.
  `League.expansion` keeps the record (additive; its presence also asks the schedule to even out 33 clubs).
- Side offers: at most eight clubs call, at most one first-rounder an offer and three in all, and a club pays 60% of what it saves, 85%
  if asked for more. Once.
- `Career.startAtOffseason(undefined, true)` opens the first June; `drawUpEntryDraft` is the old awards-night block, moved
  so both roads use it.
- Worker: `expansionStart`, `expansionAct`, `startCareer.expansion`, answer `expansionDraft`. All additive.
- Men taken carry `via: 'expansion'`: revenge games, profile and story lines read it.
- `src/engine/career/expansionClub.test.ts` plays the whole flow. Pictures: `scripts/dev/expansion-snap.mjs`.

## Measured 2026-12-28
- First seasons with the staff's own list, no moves by the GM: 8th, 18th, 25th and 20th of 33 on four fictional leagues,
  11th and 20th on an imported one. Taken before the limit of three first-rounders went in; offers were asked up, none accepted.
- A normal career over two rollovers, and a copy of an old save loaded and played on 25 steps: every snapshot compared is
  byte for byte the same as before this work.

## Not done
- The league never adds a club in the middle of a career, so an existing club never writes a protection list.
- The owner's letters, revenge posts and lottery news are English only, like the pools beside them.
