# Game design review (2026-12-22)

Max's question: is the loop good, and is the balance of realism and fun sound? Judged from two fresh autopilot careers on
today's `improve-loop` (the fictional league that ships, 5 seasons; the real-roster import, 6 seasons), one season's decisions read in order, and the design docs. The autopilot isn't a person: it shows what the
game asks for, not how it feels. The in-app playthrough comes next and can overrule anything here.

## Verdict

The idea is right: one club, real people, consequences, a world that remembers. The year has a good shape and the summer
is the best part. Three things hold it back, in this order.

### 1. The game we test is not the game we ship

Development, scouting and the feel of the world are mostly judged on the real-roster import. The build leaves that out,
and a new career starts in `generateLeague()`: 32 clubs and their farm teams. Measured there over five seasons:

| | Fictional league (ships) | Real-roster import |
|---|---|---|
| Junior, college and European leagues | none | yes |
| First NHL games | about 120-155 a year, median age 18-19 | not compared |
| First contracts negotiated, whole league | 1-5 a year, all by the user's club | 128-214 a year |
| AI clubs under the salary floor | 0, 2, 7, 13, 10 | 0, 3, 2, 1, 0, 1 |
| Summer free agent class | 224 growing to 580 | not compared |
| Standings spread (NHL 12-16) | 15.6, good | 18.2, too wide. Measured again 2026-12-23 over 6 seasons each: 17.6 and 19.6, now 15.5 and 16.1 (`LEAGUE_PARITY`, quickSim.ts; ten real seasons: mean 15.5, 12.6 to 20.0) |

So call-ups from junior, In the system, regional scouting and World Juniors stories have little or nothing to work with in
the shipped world. The chain, measured on opening-night rosters over the same seed (about 735 men):

| Opening night | 2025 | 2026 | 2027 | 2028 |
|---|---|---|---|---|
| Under 20 on big-club rosters | 33 | 81 | 130 | 135 |
| On entry-level deals | 0 | 56 | 130 | 194 |
| Aged 23-29 | 439 | 409 | 341 | 307 |
| Aged 23-29 without a club | 0 | 51 | 126 | 206 |

With nowhere else to play, drafted teenagers go straight to pro rosters and push out men in their prime. More of each
payroll goes to cheap entry-level deals while the cap rises, which fits the clubs sinking under the floor.

**Recommendation:** make this the top job. Give the fictional world its own junior, college and European leagues, using
the plumbing the import already uses. That is content and generation for existing systems, but it is large enough to need
Max's yes. Until then, every new feature is checked on both worlds.

### 2. The middle of the season doesn't ask hockey questions

A regular season asked the autopilot 18-22 people questions and convened 7-11 meetings. In the fictional run, handing the
meeting to the assistant changed nothing in 37 of 42. Apart from trades, the hockey decisions were a season plan and a few
roster moves. The people scenes are the best writing in the game, but nothing ties October's choice to February.

**Recommendation:** one thread per season, built from parts that exist (season plan, meetings, promises, postgame):
- **Bet** in September: what this team is, and who it depends on.
- **Check** about every ten games: did it work, who was right, one change to make on the lines or the roster.
- **Settle** in April: the bet is read back, with names.
- A meeting convenes only when a choice in it would change something. Otherwise it is a line in the inbox.

### 3. Losing bites, but goes quiet first

The rebuild clock (20 Dec) works: the import career finished 24th, 25th, 25th, 32nd, 29th and 30th, ran a three-year plan,
got one more year on the hot seat, was warned twice and was fired. Before that sixth season there was no warning at all,
and the fictional club fell from 5th to 19th, 27th and 27th without one while the owner's target dropped from 11th to
31st. Forgiving is right; silent is not.

**Recommendation:** when the bar drops, the owner says so and wants something for it: a date, a name, a budget.

## Realism and fun

Sound in principle, with one rule to hold to: **realism in outcomes, convenience in process.**
- Keep real: scouts being wrong, aging, the cap, standings, what a player is worth. Surprises come from these.
- Keep light: paperwork, eligibility rules, day-by-day waiting. The game should apply the rule and say why in one line.
- Test for new realism: does the player see it, and does it change a choice? If neither, stop at "believable".

## Cut or stop
- Meetings with nothing at stake.
- More calibration passes that only the import can show.
- New surfaces. There are about 60 screens; the next gains are in linking them.

## Not judged
How it feels to a person, the first hour, match viewing, and whether players notice the payoffs.
