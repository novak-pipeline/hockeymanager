# Staff meetings V2 + the pre-draft war room (2026-12-13)

> The regular in-season meeting described here was replaced on 2026-12-22 (docs/MEETINGS-DESIGN.md, "The weekly
> huddle", as built). What still stands: the playoff meeting, the briefings, and the pre-draft war room.

Owner's ask: "more dynamic, less repetitive, feels like it means something and understands current state",
plus "a more important scout meeting before the draft". Bar: sitting with a real NHL hockey-ops staff.

## How it is measured

`src/engine/career/staffMeetingAudit.harness.test.ts` runs full seasons on the autopilot. It catches every
convened staff meeting before the AGM would take it, makes real GM calls (it alternates between backing the
staff and leaving things alone, so follow-ups get exercised), and dumps every line. It also catches the
pre-draft war room. It is excluded from the suite:

    SM_RUN=1 SM_SEASONS=2 SM_SEED=2031 SM_TAG=x npx vitest run src/engine/career/staffMeetingAudit.harness.test.ts --no-file-parallelism
    # imported league: add SM_MOD=<path to mods/nhl-ehm/database.json>

Reports land in `docs/autopilot/staff-meetings-<tag>.md`. **Spoken lines** are the opening, each pitch and each
reply. Titles and fact rows ("Record 19-23-3 · 41 pts") are labels and data, and they are meant to keep their
shape. **Relevance** counts the facts that were true on the day: a 3+ game streak or skid, injuries, a starter
under .895 over 8+ games, the deadline inside 21 days, cap space under $1M, a player with morale under 30. A fact
counts as raised when the agenda mentions it. **Overlap** is the share of a meeting's line skeletons (names and
numbers masked) that already appeared in the previous meeting.

## Before → after (same seeds, same harness; baseline = `improve-loop` @ 6b1359f3)

| run | spoken repeats, exact | spoken near-dupes | overlap with previous meeting | relevance | follow-ups | second voice | raw "/100" ratings |
|---|---|---|---|---|---|---|---|
| vanilla seed 2031, 2 seasons | 33.9% → **7.1%** | 77.4% → **18.8%** | 74.6% → **36.4%** | 13/19 → **17/19** | 0 → **11** | 0 → **12** | 8 → **0** |
| vanilla seed 77, 2 seasons | 23.7% → **0%** | 60.5% → **2.3%** | 62.7% → **32.7%** | 8/8 → **7/8** | 0 → **2** | 0 → **7** | 4 → **0** |
| imported NHL league, 1 season | 26.5% → **9.4%** | 65.3% → **15.6%** | 60.7% → **38.3%** | 7/9 → **10/14** | 0 → **3** | 0 → **9** | 6 → **0** |

The two vanilla rows were re-run after round 2. The imported row is from round 1; the round-2 imported numbers are
in the round-2 table below. Seed 77's relevance moved from 9/10 to 7/8 because the rest fix changed which
meetings convened, so a different set of facts was being judged; the one miss is a win streak.

Gates over every line (war rooms included): AI vocabulary 0, stock phrases 0, unfilled slots 0, "1 points"
plurals 0. Padded briefings ("we've got some flexibility", "steady as she goes") went from 1–2 per save to 0.

Before, the goalie and deadline facts were never raised (0/4 and 0/2 on seed 2031); after, every one is. What the
imported league still misses is the cap squeeze: 3 of 7 meetings. It ranks below form, injuries, the deadline and
the schedule, and a quiet meeting carries at most two briefings. This is deliberate. Reading "we're up against
the cap" every fortnight was the padding the owner complained about.

## What changed in the staff meeting

- **State-keyed pools.** `staffMeetingLines.ts` holds the lines, keyed on what is true: early season, a skid, a
  win streak, chasing or holding the last spot, deadline weeks, the next opponent. Each state gets 3–6
  equal-specificity siblings. `pickFresh` skips any variant used in the last ~8 meetings
  (`StaffMeetingMemory.recentLines`, persisted). Bugs fixed: "won 1 straight", "the next 4 won't be easy" over an
  average opponent ranked 11 of 16 (top and bottom are now thirds of the league), "goals against" blamed when GF
  was higher, a slump that only fit a defenceman's scoring, and "Best line: 55/100" (a hidden number).
- **The room remembers.** Every resolved decision is stored with the numbers it started from
  (`StaffDecisionRecord`: points, GP, saves, AHL line, team record). Ten-plus days and three-plus games later, the
  staff member who raised it reports back: "Back to Valtteri Toivanen. Since we called him up, he has 4 goals
  and 5 points in 9 games. That one worked. I'd leave it alone." Or, when the GM went the other way: "At the last
  meeting, we left Mason Eriksson on the farm. 11 points in 11 AHL games since. I'm raising it again, for the
  record." Each decision comes back once and is dropped after seven weeks. The text stays neutral: nobody is
  docked, and delegating counts as the staff's own call.
- **No re-pitching.** A player the room made a call on in the last three weeks is not raised again as a fresh
  problem; his follow-up carries the story. After the GM says no to one call-up, the AGM waits six weeks before
  pitching the next kid, unless that kid is clearly better. Slumps and grievances are briefed at most once a
  month per player, and the farm report rides along once a month.
- **Staff disagree from their leanings** (`StaffLeanings`). Each comes from an EHM attribute, or from demeanour
  on fictional staff:
  - a head coach low on developing youngsters pushes back on a call-up; one high on it backs it;
  - a patient head coach defends a slumping scorer, an impatient one wants him sat;
  - a fiery one wants a flagged player in the lineup;
  - a cautious AGM warns that a hot depth player is beating easier minutes;
  - on the goalie item, the AGM argues from the backup's real save percentage.
  
  The UI shows the second voice under the pitch (`replies`, additive on `StaffMeetingProposalView`).
- **New facts in the room:**
  - *the crease*: a starter under .895 over 8+ games, as a decision ("Start Hayden Anderson" flips the lines'
    goalies for real; new `swapGoalies` action, default keep);
  - *the deadline*: inside 21 days, buy, hold or sell from the playoff gap, plus cap space and the expiring men;
  - *a sore player*: morale under 30, with the reason he actually remembers (scratched, buried, a broken
    promise, contract talks, ignored);
  - *the race*: points from the playoff line, on the form briefing;
  - pitches cite the season line ("Samu Berg has 2 points in 13 games"; "Teemu Yermolov is forcing the issue: 27
    points in 27 games"), but only when the line supports the pitch.
- **Quiet weeks are short.** The cap item appears only when it binds. Line chemistry appears only when a line is
  genuinely broken. A meeting with nothing to decide carries at most two briefings.

## The pre-draft war room (`preDraftMeeting.ts`, `PreDraftMeetingScreen.tsx`)

It convenes on the awards-night press (June 18), after the lottery and the combine and a week before the draft.
It is a soft beat gate (`preDraftMeetingPending`): it opens itself, and Continue from the room or past it hands
it to the head scout. The phase-0 press count and labels are unchanged. On the wall is the final board: our rank
against the public lists, who of ours saw each kid, the season line, the combine (ties counted: "top 8 in the
agility test", never "1st" on a shared score), our own interview read, and whether he'll last to our pick.
The GM makes these calls:

1. **The top of the board.** The head scout leads and the coach weighs in by system fit. Options: lock our
   top 3 in order, lock the leader only, or keep the board open.
2. **Area scouts push their guy.** A scout only pushes a kid he personally watched (`scoutHistory`), using his
   own bias. The head scout gives the honest counter: one scout's read, a combine faller, or a public rank that
   says he'll be there later. Options: move him up the list, or leave him where he is.
3. **Red flags.** A concerning interview in *our* room, a real current injury, a body our scouts don't trust
   (well-scouted and injury-prone), or a top name nobody saw. Options: take him off the board, or keep him (the
   default; the staff never strikes a name for you). When most of the board is unseen, as in a vanilla league,
   this becomes one honest coverage admission instead.
4. **How we pick.** Best available, or lean to the position the system is short at (the same under-24 count the
   draft-day advice uses). The coach states his lean.
5. **If we move.** Trade-up and trade-down prices off `slotMarketValue`, the same chart the trade desk uses.

The calls become the club's `PreDraftPlan` (persisted). `userAutoPick` reads it: locked names first, boosted men
up five places, a need lean worth three, a struck name never. The war-room advice cards drop struck names and
put locked ones first. The draft board shows "Locked", "Moved up" and "Off board" badges. Skipping is never
penalised: the head scout locks the staff's top three, strikes nobody, and picks best available, which is what
the auto-pick did before.

## Contracts and saves

All changes are additive: `views.ts` (proposal `replies`, `PreDraftMeetingView`, `PreDraftPlanView`, `warRoom`
on board rows, dashboard `preDraftMeetingPending`, snapshot `staffMeetingMemory` / `preDraftScene` /
`preDraftPlan` / `preDraftLines`), and `protocol.ts` (`get/submit/delegatePreDraftMeeting`). Old saves load with
a blank memory and no plan.

## Round 2 (2026-12-13, "continue on all")

Measured with the same harness, now with three more counters:
- the coach's postgame quote on every game;
- the podium headlines that reach the inbox after big wins and losses;
- the board's mail.

`SM_DELEGATE=1` lets the AGM take every meeting (the autopilot's path). Baseline is `improve-loop` @ 28e30015.

| run | postgame quote repeated within a season | most-used quote per season | podium headline repeats | board mail repeated word for word |
|---|---|---|---|---|
| vanilla seed 2031, 3 seasons | 65 → **9** (of 185) | 3× → **2×** | 22 → **18** (of 105) | 6 → **1** (of 20 / 16) |
| imported league, 2 seasons, AGM runs every meeting | 90 → **7** (of 176) | 4× → **3×** | 16 → **10** (of 93) | 0 → **0** |

**Bugs handed over by the career bug hunt**
- *The AGM rested the same man every couple of weeks.* The physio's rest item read the modelled injury risk.
  That risk is mostly structural (proneness, age, balance) and clamps at 100, so a fragile veteran read "high
  risk" fresh or tired. The delegated default (rest) sat him, he came back fresh, and he was flagged again. Now
  the physio raises a rest only for the part a rest fixes: fatigue that multiplies his risk by 1.2× or more. He
  never raises it for a man already resting, and not again within five weeks of a rest
  (`staffRest.test.ts`). Neither baseline run reproduced the cadence: neither league produced a single
  rest-through-meeting. So the fix is proven at unit level, not by the harness.
- *Board mails word for word every season.* The AGM-sat meeting, the minutes headline, the deadline
  checkpoint, the season-review headline and the skipped-review note now come from `boardMail.ts` pools of three
  or more per state. `pickSeasonal` skips any variant used in the last three seasons. The AGM-sat meeting used to
  send two mails (a fixed "handled" note plus the GM-voiced minutes, "You accepted the objective"); it now sends
  one, in the AGM's name.
- *Coach postgame quotes.* The big-win and big-loss buckets were 8 deep against about a dozen such nights a
  season; quotes and headlines are now 12–13 deep. Every postgame quote can also carry a second sentence
  anchored in the game: the skater with 2+ points, or a goalie who faced 30+ shots at .930 or better. ("{star}
  scored two. When he plays like that we are a different team." / "We hung {goalie} out to dry. 34 saves and
  he still took the loss.")

**Own shortfalls**
- *Follow-ups for development plans* (a month or more on, judged by whether he has actually improved, said in
  words: "It's showing: he's a better player than when we started" / "Nothing to show for it yet").
- *Follow-ups for one-game scratches that became several:* "He's dressed for 1 of our 7 games since. That's
  longer than we talked about."
- *A track record.* Every follow-up that proves its man right or wrong moves his score (−3..3, saved in
  `staffMeetingMemory.trackRecord`).
  - A voice at +2 leans on it: "You saw how Mason Eriksson went. Trust me on this one too."
  - A voice at −2 owns it: "Take it with a grain of salt after Kasper Ulmer, but that's my read."
  - A head coach whose calls went wrong stops pushing back; one who has been right argues past his usual line.
- *More traits feeding disagreement:*
  - a firm physio (physiotherapy) answers a coach who wants a flagged man in ("If he plays, it's against my
    advice, and I want that on the record");
  - an assistant coach's tactics rating sides with or against a system change.
- *The cap when it matters, at most once a month.*
  - When it binds (under $1M).
  - In the last five weeks before re-signing season, with next year's room and the deals running out: "I want
    you thinking about next year's cap now. $18.1 million free, 4 contracts expiring."
  - In deadline weeks the deadline item carries it.
  - Remaining miss: on the imported run the cap squeeze was raised 1 of 3 times. The monthly cap keeps it from
    being padding, and two of those meetings fell inside the month after it was raised.
- *The war room's trade-up and trade-down are real actions.* Each scenario is built against the real slot holder
  and our pick ids (`PreDraftMove`). "Make the call" opens the trade builder on that club with the picks loaded
  on both sides. It reuses the existing trades deep link (`givePicks` plus a new `receivePicks`); there is no
  second builder. A trade-up is offered only when one of our other picks covers the gap on the chart.
- Small fixes:
  - a sour player now rides above routine briefings;
  - "the Iron Lake Forge" is capitalised when it opens a sentence;
  - "six weeks ago" is spelled out.

## Still short

- The cap squeeze is still under-raised when it binds all season (once a month by design).
- The rest-cadence bug did not reproduce in any harness run, before or after. The fix is covered by unit tests,
  not by a reproduction.
- Podium headline repeats only fell 22 → 18 on the vanilla run. The streak and milestone headline pools (flat,
  8 deep) now carry most of the remaining repeats.
- After "make the call", the war room stays pending. The GM returns to it with Back, or Continue hands it to
  the head scout. A trade made on the desk does not re-cut the war room's pick list until next season.
- Vanilla generated leagues have no amateur feeder leagues, so the war room there is mostly the public book.
  It says so honestly, but it is thin. The imported league is where it shines.
