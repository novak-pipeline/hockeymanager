# Retired players who go to work on a staff

Counted with `src/engine/career/retireeCareers.harness.test.ts` (off unless `RC_RUN=1`) on the fictional league, and read
off one long save. Code: `src/engine/league/retireeCareer.ts` (pure), the retiree section of `career.ts`.

## What was weak, worst first

1. **They were bad at it, for ever.** A man was rated as a coach or scout from how well he still played on the day he
   stopped. Former players were the worst staff in the league, and no season on the job made them better.
2. **The men you remember got nothing.** Stars mostly want an office. An assistant GM's chair went only to a man
   already about as good as the one in it, so with (1) they nearly all missed out.
3. **Nobody moved up.** No scout ever became an assistant GM, no former player ever a general manager, and a head coach
   needed years off the ice but not one season behind a bench.
4. **You could not ring your own man.** Done was done. He never said no either, except in the talk when he stopped.
5. **You could not see who he had been.** One sentence on a staff page: no clubs, no card, no jobs since.
6. **The books.** A man who lost a job was forgotten or could be listed twice, and could be hired while on the market.

## What is built

- **Who he was decides what he can be; seasons decide how much of it he has.** A leader with the room makes a coach, a
  reader of the game a scout. He starts below the men who have done it for years and passes most of them if he has it.
- **A record of every job**, with seasons, kept in the save. An older save reads it off its staffs when it loads.
- **The ladder.** Three seasons on a bench before a head coach's job; four in the game before assistant GM; about seven
  before general manager. Big names get there sooner. At most two become assistant GM in a summer.
- **Winters at home first**, zero to four. A club legend or a very long career means a year at least before another club
  can have him; his own GM may ask sooner and may be told no. Some who said they were finished come round later.
- **His last season counts at once** in what the news says he did for you (`gamesForUsToDate`), a traded man's by club.
- **Clubs replace a man instead of adding chairs**, and an old club calls first about two times in three.
- **The call.** Ring any man with 80 games for you, two seasons after he stopped. Once a season, and his no stands until
  the next. The page says beforehand that he may refuse. On July 1 one man with 200 games for you may ring first.
- **Old teammates** (three at most) are a little happier for a while. Their pages say why; so does the hire message.
- **Seen**: playing days, clubs, card, jobs since and old teammates on his staff page; the jobs on his player page.
- **News** in full only for your old players and big names. The rest go in the digest.

## Not built

- Adviser or ambassador, radio and television, head scout, farm coach: the game has no such chairs. An ambassador with
  no work to do is a name in a list, so it waits until there is something for him to do.
- A general manager who used to play has no page of his own beyond his player page.
- Goalie coach is an assistant with that specialty, as before.

## Ten summers on the fictional league, same seed

| | before | after |
|---|---|---|
| first jobs | 42 | 50 |
| same year he stopped / later | 13 / 29 | 15 / 35 |
| at a club he played for | 40 | 32 |
| moves up | 0 | 3 (one head coach, two assistant GMs), and more in the last July |
| assistant coaches, middle rating: former players / the rest | 41 / 62 | 59 / 63 |
| scouts | 45 / 60 | 62 / 60 |
| assistant GMs | 49 / 61 | 66 (two men) / 58 |
| the fifteen biggest names with a job | 2 | 4 |
| listed twice, or employed and on the market | 8 | 0 |

No former player became a general manager in the ten summers: it takes about seven seasons of staff work. The unit test
covers it. A man who said he was finished takes the call about 15 times in 100 with 100 games for the club, 30 with 600.
