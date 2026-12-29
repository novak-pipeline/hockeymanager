# Staff contracts (queue item 11), design 2026-12-23

Every man on the staff has a deal: a salary and a last season. Deals end on June 30. The GM settles them, or tells his
assistant GM to. Nothing signs itself.

## The year

1. **May, the season is over.** One mail: whose deals end June 30, and who has called about them. It opens Staff > Staff Deals.
2. **May and June.** For each man the GM can pay what he asks, offer less and haggle, let him go, or sign somebody else in
   his place. Two or three offers and he names his last number; that number stands until June 30. He never walks out of the room.
3. **July 1.** Whoever has no new deal:
   - a man another club called about goes to that club;
   - everybody else stays for the season on last year's pay, without a deal, and can be signed any day.
   One mail says so, and only when something happened without the GM.
4. **Opening night.** A desk a man walked away from, still empty: the assistant GM finds somebody to cover it for the
   season. A desk the GM emptied himself stays his business, down to one man in each job.

The head coach and the analyst are never lost by doing nothing. The game needs a head coach, an assistant GM, an assistant
coach, a scout and a physio; the last man in a job can only be replaced, not just let go.

## The money

- Pay follows the job and how good he is, with some noise. Assistant coaches $250k to $850k, assistant GMs $300k to
  $1.2M, physios $90k to $230k.
- Scouts: $85k to $205k by their seasons in the game, not by how good their eye is (Max, 2026-12-23). A good young scout is
  the bargain. `startedYear` on the man; old saves get one when they load.
- Head coaches: $900k to $6M, and two of the same quality can be more than a million apart (Max: "coach pay can differ").
- No published table was used: these are set
  from general knowledge of the league and are easy to move (`PAY`, `staffDeals.ts`).
- The owner pays for the head coach himself, up to a ceiling. Everybody else comes out of one staff budget, about a fifth
  over what clubs spend on average, never less than the current bill plus a little. It cannot trap the GM.
- A man let go before his deal ends is paid until it does or until another club hires him. For the staff that counts in the
  budget; it is what makes a long deal a decision. The head coach's settlement is the owner's.
- Staff pay comes off the operating result on the Finances screen.

## What a man asks

`standing()` reads what the GM can see: a scout's finds and misses, how often he was right in meetings, an assistant's
power play or penalty kill, a coach's season against the projection. That moves the going rate for his job. A club calling
and being overruled again and again push the number up; being listened to brings it down a little.

## The assistant GM

- "Let him handle it" on the screen (`staffDeals.mode`), or for one man, or for everybody left. He signs men at a fair
  haggled price and replaces a man only when his record is poor and there is somebody clearly better on the market. He
  does not do his own deal: the owner does. One mail lists everything he did. No cost for using him.
- When the GM keeps the job, the assistant GM gives a view on each man, except on himself.

## One market for everybody (built 2026-12-29)

Max: "other teams should shop the staff market if they dont already". They did so on one day only, July 1, from a stored
list of men between jobs that no new name was ever on; a club that fired its head coach got an invented man. Now there is
one stored list, and all clubs hire off it. Code: `staffClubMarket.ts` (rules), "one market for everybody" in `career.ts`.

- **Who is on it.** Men who left or were let go by any club, fired head coaches, former players who had a job, and new
  names every April. Head coaches sit in `coachMarket`, the rest in `staffDesk.market`. Each job has a floor (new names
  come in) and a ceiling (the longest without a job go); after two summers without work a man is out of the game.
- **Leaving.** When the regular season ends each other club's men with a deal that is up are settled: most stay, some have
  a day between then and mid July on which they go. Nobody leaves a club still in the playoffs. The only man in a job
  works on until the next one is signed. Before July 1 a club may also swap a man whose deal is up for a free one who looks
  clearly better; that is where good men go first. A new head coach may still change his assistants in July.
- **Hiring.** Once a week the clubs with an empty chair look, 60% of them on any week. The order leans to clubs men want
  to work for (money, last table, how sharp the office is). A club sees a man roughly (`seenRating`), adds a little for a
  region or specialty it lacks, stays inside the same budget rule as the GM, and lowers its bar the longer the chair is
  empty. Opening night fills whatever is left. In season it is a trickle, plus any bench that changes.
- **Head coaches.** A club that fires one picks from the list by quality as it sees it, how his system suits the roster
  and, when it is rebuilding, how he is with young players. A former player ready for a bench may still come first.
- **The GM's talks.** A man he has made an offer to is never signed under him. If a club wants him, he says so and waits a
  week (`StaffCase.rival`). He does not leave on a day the GM made him an offer. Talks nobody has touched for three weeks
  no longer hold him.
- **What the GM hears.** A strip on the Job Market with the last three weeks' signings, one line in the league digest in
  July, and a mail only about a man he was talking to or had starred. At most one mail a day.
- **His own staff.** With the staff left to the assistant GM, he fills an empty chair off the list. A man let go mid-deal
  comes off the bill the day another club signs him; the coin toss on July 1 is only for the analyst and the adviser.
- **Reputation.** The GM's name does not make anybody better. Men on the list ask him up to 5% less when it is above 50
  (`staffAskPct`, one point for every six), and settle lower with it. The Job Market and the GM Career page say so.
- **Retired.** A man who stops after a long career (24 seasons, 28 for a head coach) shows as "retired" in the strip for
  three weeks, and the July digest names the three best-known.
- **Two staffs.** Old saves can hold a man at two clubs. `mendDoubleStaff` runs at load: he stays where his deal is newer,
  then longer, then with the GM, then for better pay. The other club has a chair to fill, or a new man at once if he was
  its only one in the job. The GM never loses his only assistant GM or head coach to this.
- Outside it: analysts (other clubs have none stored) and the staffs of farm and foreign clubs.
- Harness: `staffClubMarket.harness.test.ts` (`SM_RUN=1`).
- Measured, 32 clubs over five seasons: every chair at the other clubs is filled off the list or by a former player, the
  list holds about 65 to 75 men and is never empty in a job, and the market takes under 0.2 seconds of a season. New names
  come in a step below the men in the league (`newNameRating`): without that, clubs keep signing the better half and staff
  everywhere drifts up year after year.

## Old saves

Men without a deal get one when the save loads: one to three seasons left, staggered. A save loaded in the summer starts
them next season, so nobody's deal ends the day the update arrives.

## As built (2026-12-23)

- Code: `staffDeals.ts` (pay, asks, answers, the assistant GM's view), `staffDealLines.ts` (text), the "staff deals"
  section of `career.ts`, `StaffDealsScreen.tsx`. State: `contract` on each man, `staffDesk` on the save.
- Hiring from Staff Deals or the Data Hub signs a standard deal: three years for a head coach, two for everybody else. On
  the Job Market the GM makes the offer himself.
- The scouts looking for work used to be as good as the best departments, so replacing always won. They are pulled toward
  the ordinary now (`freeScouts`).
- Staff quality shows as stars on every screen; men on the market by reputation, which can be a step off.
- Judged, not sourced: every pay number, the share of men who leave each July, how often another club calls.

## The Job Market (queue 11b, built 2026-12-23)

One list of everybody looking for a staff job, laid out like Free Agents: a tag for the job, filters (job, stars, price or
"fits the budget", region or specialty, a scout's seasons, up to four 1 to 20 attributes), sorting, search. The man picked
is on the right with his sheet, who he would replace, and the offer.

- Every man has a 1 to 20 sheet. Imported men keep theirs; the others get one drawn from how good he is (`staffSheet`,
  `staffMarket.ts`), the same every time and never stored. On the market the numbers are what the league says: up to two
  off either way (`heardSheet`), like the stars.
- He asks the going rate and has 5 to 13 percent of room under it. Three offers, then his last number, which stands until
  next summer (`staffDesk.jobTalks`).
- The budget is checked before he answers, so he never says yes to a job the owner will not pay for.
- Photographs: `scripts/dev/job-market-snap.mjs`.
