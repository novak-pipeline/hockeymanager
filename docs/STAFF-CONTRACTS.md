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

## Around the league

On July 1 the other clubs settle theirs. Men move between clubs, some leave the game, new ones come in, and a new head
coach often brings his own assistants. The men between jobs are the market the GM hires from.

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
