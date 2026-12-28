# The second affiliate: a club one level under the farm

**Off since 27 December 2026 (Max): `Career.secondAffiliates` is false in the game. The tests keep it working.**

Asked for by Max on 27 December 2026: "affiliate clubs (one below our AHL team)". The rules and their sources are in
`docs/FARM-SYSTEM.md`, "One level below the farm".

## What we have
Both worlds already play a 20-club league one level under the farm (canonical key `ECHL`; the fictional one is the
Interstate Hockey League): schedule, standings, lines, player numbers, a playoff and a champion. A man on one of those
rosters already plays, collects numbers and files a history row. What is missing is the link, the move, and somewhere to
see it. So nothing here is a second simulation: a man sent down moves onto that club's roster.

## The plan
1. **The link.** `Team.lowerAffiliateId` on every big club. There are 32 big clubs and 20 clubs below, so twelve of them
   serve two big clubs and eight serve one. Paired by distance on the map; a mod may name its own pairs
   (`ModTeam.lowerAffiliate`). One pairing may change hands in a summer, about one summer in three, with a line of news.
2. **The move.** From the farm only, and back to the farm only. `Player.lowerFarm` remembers who owns him, where he is and
   since when; it is cleared when the next season opens. Pure rules in `src/engine/league/lowerFarm.ts`, the moves in
   `career.ts`. He stays in the organisation: contract count, own-player checks, practice focus.
3. **What it does for him.** Real games there. Development counts them below farm games, and points against that level can
   match his par but never beat it, so the farm lineup stays the better place for anyone who can hold a job there.
4. **Everyone else.** AI clubs send the goalie who never dresses and the scratched kids, and bring men back when the farm
   is short. The same shortage brings the GM's men back, with a mail. When that league is done, everyone comes home.
5. **What the GM sees.** A block under the farm roster (club, place, record, our men and their numbers, who is hot, what
   the AGM would do), "Send to <club>" and "Bring up" on the right-click menu, one AGM mail when a man is stuck, and a
   chip on the club's info page.
6. **The calendar.** Farm-level leagues used to end in January, because their schedules were numbered from day one with a
   game every day. They are now spread over the big league's season, or a man sent down in February would play nothing.
7. **Old saves.** The links are made on loading. The calendar changes at the next season opener.

The GM does not run that club: no lines, no signings, no tactics.

## State, 27 December, held for a free slot
**Done:** all seven points above, commit 47543037. Both typechecks print nothing. Tests: 1840 passed in data, league, world,
components and translations; 1344 passed in worker, story and about forty career suites. Two fictional seasons played through:
nobody on two rosters, every man home each summer. A copy of Max's save loaded, linked all 32 clubs, rolled into the next
season, sent a goalie down, saved and loaded again.

**Left:**
- Nobody has looked at the screens. The block and the row button on the Farm tab, the menu, and the club page chip need a
  look in all three places once the game is closed.
- The full test set has not been run on this commit.
- The summer change of partner is tested as a rule only; neither probe summer produced one, so its mail has not been seen.
- That a sent-down kid really develops better than a scratched one follows from the games he gets; it was not measured.
- A man down there has to come back to the farm before he can be traded or called up. The AGM's reasons and the menu labels
  are in English only, like the rest of that page.
- A save in mid-season keeps its old calendar, so its lower league may already be finished. The new one starts in autumn.

**For Max:** twelve clubs below serve two big clubs. In reality almost nobody shares and two or three big clubs have none.
Is sharing fine? Also fine as limits: five men, one of them a goalie?

**Next, not started:** the expansion-club mode (Max's yes, 27 December). The old plan is in `docs/HOCKEY-SOUL.md`, "The
expansion draft: a plan, not built". `docs/WORK-QUEUE.md` line 265 still says to wait until after release; the newer yes
overrides it. Promotion/relegation is on hold: nothing more on that mode.
