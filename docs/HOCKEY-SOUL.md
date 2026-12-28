# Hockey soul: the five leftovers

Asked for by Max on 2026-09-26, picked up 2026-12-23 as item 19 of `docs/WORK-QUEUE.md`. Four are built. The fifth, the
expansion draft, is a way to start a career; a club that joins mid-career is still a plan (last section).

## The audit

| Piece | What existed | What was missing | Now |
|---|---|---|---|
| Outdoor games | Nothing | Everything | Built |
| Goalie confidence | `player.form`, a hidden hot/off night, a playoff run factor. Nothing the GM could read, and nothing with a cause | A state that follows from his own nights, in words | Built |
| Lasting traits | Style badges read off the ratings; `devYear` | Anything earned from an event | Built |
| Old players as staff | Most of it: a plan for every retiree, the Job Market, summer hires by the other clubs, news, Hall, biography | Sheets that fit the man; a wait before a head job; any memory of the games he played for us | Finished |
| Expansion draft | Nothing: an unused `'expansion'` acquisition kind and a club "character" word | A new club, protection lists, the draft, a 33-club league | Start as the new club: built. Mid-career: plan below |

## How each one works

**Outdoor games** (`engine/league/outdoorGames.ts`). Existing fixtures move outside: one on New Year's Day (or the day on
either side, when nobody suitable is home) and, about two seasons in three, one on a Saturday in February. Points and
opponents never change. Hosts are cities with a real winter; rivals and division games come first; no host twice in six
years, unless every other host is away that week. It shows on Home, Schedule, Calendar, the match-day card and the match
header, in the news when named and when played, and in 3D (no roof rig, open sky, snow when it snows; from the broadcast
camera the snow reads mostly against the stands). The weather is told once it is the next day to play. It has no effect on play.

**Goalie confidence** (`engine/league/goalieConfidence.ts`). Moves on his own nights: a shelling, a shutout (two running
most of all), a run of good or bad starts, winning or losing the net. A calm goalie takes a bad night better. Worth at
most 4% of the goals he gives up, about .004 of save percentage. It fades every day, faster from below than from above,
has a floor, and is wiped each October. The GM reads one of five words with the reason on the profile and by the goalies
on Tactics; the goaltending coach writes at most twice a season. The sims never change goalies mid-game, so nothing says
he was "pulled": the words are "lost the net" and "won the net".

**Lasting marks** (`engine/league/lastingMarks.ts`). Four kinds, each once a career, on the profile with the event, the
year and what it does:

| Mark | Earned by | Does |
|---|---|---|
| Big-game player | Cup-winning goal, Game 7 overtime winner, Game 7 shutout, playoff MVP | 1.5% better in playoff games |
| Captain of champions | Captain of the Cup winner | More weight in the room |
| Back from a long injury | 14 or more club games missed with one injury, then 40 played | More determined |
| Sold on | Traded after ten straight seasons with a club, without asking out | Less loyal from then on |

Imported careers can lack the season before the career begins. That year neither counts nor breaks a man's run.

**Old players as staff** (`hireRetiredPlayer`, `retireeLeans`, `aiRetireeHires`). His sheet now leans on what he was: a
goalie coaches goalies, a scorer the power play, a captain handles men, nobody knows the cap. Most take a year off before
a job; a bench of his own waits three years. News of a hire says how many games he played for us, when he did.

## How often it happens

`src/engine/career/soul.harness.test.ts` plays seasons on the autopilot (`HS_RUN=1`; `HS_CALM=1` takes confidence off the
ice for comparison).

Measured 2026-12-23, seed 2029: the fictional league (eight seasons) and the imported database (four).

| | Fictional league | Imported database |
|---|---|---|
| Outdoor games a season | 1 or 2 (14 in 8 seasons) | 1 or 2 (6 in 4) |
| Number one goalies on a given day | 78% steady, 12% sure, 9% shaky, 1% flying, 0.5% rattled | 75 / 13 / 11 / 1 / 1% |
| Lasting marks a season, whole league | 3 to 6 (one or two of them comebacks) | 6 to 8 (one to five of them "sold on") |
| Former players hired | 28 in 8 seasons, 8 or 9 a year once men who played in this career retire | 24 in 3 summers |
| League save percentage | .902 to .906 | .896, .900, .901, .903 |

- Confidence leaves save percentages alone. Imported database with it on the ice: .8963, .9002, .9012. Taken off:
  .8963, .9004, .9019. The first imported season is that low with or without it.
- Outdoor picker alone, 24 seasons and three seeds: 37 to 42 games, 16 to 19 different hosts, at least six years between
  two home games outside for any club, the GM's own club every four or five years. On 1 January itself in 4 of 24; the
  schedule only has two games that day, so it is usually 31 December or 2 January.
- "Sold on" needs ten seasons, so a fictional league cannot show one before its tenth year. Not measured there.

**Found on the way, not touched.** An injury heals by the league day, not by the games his club plays. A man listed as out
27 games misses about 13. The comeback mark counts games really missed, which is why its bar is 14.

Photo walk: `src/engine/career/soulSnapSave.harness.test.ts`, then `scripts/dev/soul-snap.mjs`.

## The expansion draft

**Built 2026-12-28 as a way to start a career:** you run the new club (`docs/handoff/EXPANSION-CLUB.md`). What follows is the
older plan for the other half, a club that joins in the middle of a career. That half is not built.

**Why not now.** The league is 32 clubs in more places than the club list: the schedule (four divisions of eight give
exactly 82 or 84 games), the playoff field, trade-value and draft-board code that assumes 32 picks a round
(`trades.ts`, `draftRankings.ts`), a farm club and staff for every team, and a full crest, name and kit. The project is in
feature freeze and the content lock is 2027-03-01.

**What the player would get.** Once in a long career the league announces a new club, a season and a half ahead. Every GM
hands in a protection list. The new club takes one man from each. You lose somebody, and you can pay to choose who.
Taking over the new club yourself would be the best start in the game.

**Steps, each shippable**

1. *A league of any size.* Replace the fixed 32s with the number of clubs. Let the schedule balance uneven divisions
   (33 clubs: one division of nine) and prove it: every club within one home game of even, season length unchanged. Test at
   32, 33 and 34; 32 must stay exactly as it is today.
2. *A club from nothing.* Name, city, crest and kit from the existing club maker, arena, owner, staff, an empty farm club,
   cap sheet and history, added at the summer rollover. Old saves unaffected.
3. *Protection lists.* Seven forwards, three defencemen and a goalie, or eight skaters and a goalie. First and second-year
   pros exempt; no-move clauses must be protected. The AI protects by `clubAssetValue`. The GM edits a list his assistant
   has filled in, so ignoring it costs nothing.
4. *The draft.* One man per club, with a cap floor and position minimums. Side deals go through the trade code: a pick to
   leave a man alone. One screen, reusing the draft-night stage.
5. *Life after.* Early draft slot, first-season results in a believable band, revenge games for the men left exposed.

**Rules.** At most once in the first ten years, never in the first two, off switch in League rules. In the imported
league the city and name must be fictional.

**Size.** Step 1 carries the risk and touches calibration. Steps 2 to 5 are ordinary work on top of it.

**For Max.** Is it wanted for 1.0, or after release? The plan assumes after.
