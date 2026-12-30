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

## The adviser

Max said yes (2026-12-27) on one condition: he has real work to do. Rules and words: `src/engine/league/adviser.ts`. State
and effects: the adviser section of `career.ts`. Screen: `AdviserPanel.tsx` on the Staff page.

- **Who.** A man this club's own books call a legend, 68 at most. One at a time, the GM's club only. An AI club would need
  somebody to decide his jobs, and nobody would see it. Same call as for a staff job, same right to say no.
- **Terms.** $80,000 to $150,000 a year out of the staff budget, two seasons. In the last one the GM can ask him, once, to
  stay another. A man who had work says yes more often. A season without one job, and he may quit on July 1. Let go early,
  he is paid to the end, and he won't take the job again before the next season. He stays behind when the GM changes clubs. His seasons count toward no other job.
- **Work.** Three jobs from one opening night to the next, one at a time, the same man once.

| job | who it is for | if it works | the limit |
|---|---|---|---|
| time with a young player, eight weeks | 23 or under, big club or farm, while 20% of the season is left | he develops 6% faster until the end of that summer | a mentor gives 8%; the larger counts, never both |
| a talk about signing, the same day | our own man or a free agent he played with, who grew up in the city watching him, or who shares his country (one that few in the league come from) or position | our own asks 2% less; a free agent leans our way by 0.01, as if he had played here before | not on top of another discount; inside the same 0.04 as every other reason; not once his agent is at the table |
| a quiet word, four days | our own man, 27 or older, sore about something | half the grievance goes, a fifth when it is a broken promise | the cause stays |

- **Whether it works** comes from who he is (the room listened, temper, work habits), what the two have in common and the
  other man. 33% at worst, 62% at best, rolled off its own stream. When he fails through his own fault he says so.
- **Choosing well is the game.** The list puts the best match first, with the strongest reason in words: teammates and the
  season, same town, he grew up watching him, same country, same part of the country, same kind of player, same position,
  or a man who takes his work seriously or is easy to talk to. The list and the odds read the same reasons.
- **A failed job still tells the GM something true:** what the kid is furthest behind in, which club a free agent leans to
  or that nobody has called, what our own man wants or that he is sore, what the veteran is upset about.
- **He reports** by mail and on the Staff page: what he saw or was told, off the man's real traits and the real grievance,
  then how it went. If the man is gone or no longer sore, the job does not count.

Measured with `adviser.harness.test.ts` (off unless `AD_RUN=1`):

| | alone | with him | with a mentor |
|---|---|---|---|
| overall points in a year, 155 men under 24 on big clubs | 0.51 | +0.05 | +0.10 |
| the same, 293 prospects | 2.84 | +0.20 | +0.27 |

- A stint that only counted for its own eight weeks measured +0.000, so a good one also counts through the summer.
- With a free agent his word is worth about 2% of the price. In one July 59 of 622 had something in common with him, and it
  turned 2 of 177 fair offers.
- How often it works, 1,800 jobs in a direct loop (150 for each man), on the fictional save:

| adviser | best man on the list | last man on the list |
|---|---|---|
| a good talker | 56% (kid 48, signing 60, word 60) | 43% (37, 49, 43) |
| the same man made short-tempered and quiet | 41% | 34% |

  The last man on the signing list still shares his position, so he is no worst case. All 1,016 failures left a fact.
- Whole seasons with and without him differ by far more than he
  moves (other games, other signings), so they show only that nothing breaks.

## Not built

- Ambassador, radio and television, head scout, farm coach: the game has no such chairs.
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

## Jobs abroad (30 December)
- `src/engine/league/retireeWorld.ts`: after the league's own summer hiring, ready men without a job look at the other competitions, most of them near home. What a club asks for follows its league's strength; a bench or office of his own asks for more. They stay on the Job Market ("Former players"), learn at 80 % speed, move up after two seasons, and may lose the job (15 % a summer).
- The stint sits in `secondCareers` with `world: true`; the club's own staff list is untouched, only the club page's headline names him.
- NHL clubs now read his sheet before they call: 65 % / 40 % / 12 % for a rating of 60+ / 54+ / less. One man in twelve is good at a job from the first day.
- A save from before this gets its first round at the next weekly staff look, without news.
