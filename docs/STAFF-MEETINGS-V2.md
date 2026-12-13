# Staff meetings V2 + the pre-draft war room (2026-12-13)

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
| vanilla seed 2031, 2 seasons | 33.9% → **10.3%** | 77.4% → **17.2%** | 74.6% → **37.1%** | 13/19 → **18/19** | 0 → **11** | 0 → **13** | 8 → **0** |
| vanilla seed 77, 2 seasons | 23.7% → **0%** | 60.5% → **0%** | 62.7% → **28.4%** | 8/8 → **9/10** | 0 → **5** | 0 → **6** | 4 → **0** |
| imported NHL league, 1 season | 26.5% → **9.4%** | 65.3% → **15.6%** | 60.7% → **38.3%** | 7/9 → **10/14** | 0 → **3** | 0 → **9** | 6 → **0** |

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

## Still short

- Cap squeeze is under-raised on capped-out clubs (see above).
- Follow-ups cover line moves, call-ups, rests, goalie swaps and the system. They do not cover development plans
  (nothing visible inside a fortnight) or scratches beyond the one game.
- Staff leanings come from four traits. Staff do not yet carry a track record into how strongly they argue.
- The war room's trade scenarios are information only. The GM still makes the deal on the trade desk.
- Vanilla generated leagues have no amateur feeder leagues, so the war room there is mostly the public book.
  It says so honestly, but it is thin. The imported league is where it shines.
