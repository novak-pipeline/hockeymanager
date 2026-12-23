# Meetings: Read, Bet, Payoff, Learn

Status: direction approved by Max 2026-12-21 ("I like that, and I like that idea of learning where your staff
biases swing"). Pilot on the pre-draft war room (with `docs/DRAFT-PLAN-DESIGN.md`), then the staff, scout and
board meetings. Builds on `docs/SCOUTING-REALISM-DESIGN.md` (scouts' lenses and records).

## The problem

Max: "the whole meetings pick one button or the other, not just for drafting but for every meeting, I don't really
like at all. It doesn't feel engaging." Every meeting is a stack of cards: a pitch, two buttons, nothing comes back.

## The loop

Every meeting is one turn of: **Read → Bet → Payoff → Learn.**

1. **Read.** The GM asks before he decides, and he can't ask everything: **three questions** per meeting
   ("we've got twenty minutes before the call"). Which kid he digs into, and which staff member he asks, is the
   choice.
2. **Bet.** A decision stakes something visible: backing a scout's guy (the scout's trust and the GM's standing
   with him), overruling the coach (his respect, said in front of the room), or real assets (a pick, cap, minutes).
   Decisions are made on the real thing (the board, the lines), not on a card.
3. **Payoff.** The result comes back later, at the right moment, with a name on it: the next game, draft night,
   camp, the first NHL goal two years on. Credit and blame land on the staff member and on the GM.
4. **Learn.** Each payoff updates what the GM knows about his staff: **where each one's biases swing.** Next
   meeting his three questions go to the right people.

## Learning where your staff biases swing (the mastery layer)

Every staff member has consistent leanings, real in the sim (the scout's lens in scoutEye.ts, coach systems and
preferences, the AGM's trade valuation):

- **Scouts:** overrate size, fall for draft-year scorers, discount small leagues, sharp on goalies, sharp on Swedes.
- **Coaches:** trust veterans over kids, love shot blockers, play their system over the roster, sour on a slumping
  star too fast.
- **AGM:** values picks over prospects, cautious with term, likes a deal with his old club.

The GM is **never told the bias outright** at first. He learns it from the payoffs, and the game keeps the
evidence:

- each staff profile carries a **record**: his calls, what happened, grouped by kind ("on big forwards: 2 of 9";
  "on Swedes: 5 of 6");
- after enough evidence, a **read** appears in the GM's own words ("You've learned: Elkin overrates big scorers");
- the read is **recorded on the staff member's profile, under Notes** (Max, 2026-12-21): each learned lean, the
  record behind it, and when it was learned (today only scouts have a profile screen, `ScoutProfileScreen.tsx`,
  and it has no Notes section; coaches and the AGM need one), so the GM can check it any time: before a meeting, when renewing his
  contract, or when a rival tries to hire him;
- the meeting then shows the same read next to his pitch or take, as the GM's note, so the GM can discount it.

A bias the GM has learned changes how he plays: ask Lind about the Swede, not Elkin; when the coach wants the
veteran over the kid, push back. That knowledge is his own skill, carried from season to season, and it is why he
keeps one scout and replaces another (feeds scout credit and staff contracts in the work queue).

## Roster decisions: takes, not tables (Max, 2026-12-21)

"Same with roster decisions, like seeing actual takes being presented on why X player or Y player should get that
spot." Every contested roster spot (cut day, the last forward spot, the third pair, a call-up, the backup goalie,
who sits when a man comes back from injury) is argued by the staff before the GM decides:

- **Two or three takes, each from a named staff member, each from real data:**
  - coach: "Kask. He's killed penalties for me all camp, and he blocks shots."
  - assistant on development: "Rautanen. He's nineteen; another year in junior costs him more than it costs us."
  - analytics: "Kask's shots-for is the worst on the team when he's out there. The numbers say Lind."
- **Each take shows its biases** as the GM has learned them ("you've learned: the coach trusts veterans").
- **The GM decides on the lines board or the roster itself.** Whom he backed is recorded.
- **Payoff:** the next ten games come back with names on them ("Rautanen has five points since you kept him;
  the coach admits it"), or the opposite. A wrong call costs a little of that staff member's trust in the GM, and
  a right one earns some.

Takes come from the sim's own reads: line results, the coach's system fit, development needs, contracts and waiver
exposure, chemistry. One take may be self-serving (the coach wants his guy), and the GM learns which.

## The weekly huddle (Max, 2026-12-21: weekly meetings are "kind of boring, 'yes bring up person, he deserves a chance'")

Big meetings (war room, camp, deadline, board) get the full Read/Bet treatment with interactive boards. The
in-season weekly meeting is the heartbeat: about 30 seconds, three beats.

1. **Last week's payoff opens it.** "You sat Kask for Detroit. We won 4–1, and Lind had two points in his spot."
2. **Handled, in one line.** Routine moves the staff made (injury call-up, rest on a back-to-back), no buttons.
3. **One real dilemma, only when the staff split.** Two or three named takes from real data, the GM's learned note
   on each speaker's bias, a decision on the roster itself, and a payoff by next week. When the staff agree, there
   is no question that week.

The dilemma comes from the week's real situation, so weeks differ: a back-to-back (rest the star or chase points),
a rival game (match lines or play our way), a slumping star (move him down or ride it out), an unhappy player
(minutes or make him earn it), an AHL kid on fire (call him up or let him dominate), the deadline (AGM and coach
disagree on a target).

The huddle is where the GM learns his staff fastest, because it is frequent: each call adds to the record behind
the staff Notes, and a staff member who is right several weeks running carries more weight with the GM and with the
head coach.

### As built (2026-12-22)

Code: `staffRoom.ts` (the facts, reasons, answers, how a call is judged, what the GM has learned), `staffRoomLines.ts`
(the lines), `career.ts` from "The regular meeting" (finding the questions, pulling the levers), and
`StaffBriefingScreen.tsx` with `StaffProfileScreen.tsx`. The argument is cast and spoken by the deadline room.

- **It sits only when the staff split** on something the club can do today: a line, a pair, the first power play, the
  net, a call-up, a kid who hardly plays, a tired regular, a sour one, a young player's training, how we play. One or
  two questions, at least three weeks apart (one week on the "every week" setting). No split, no meeting.
- **An answer is done on the spot and holds for ten games** while the coach runs the lines. On the GM's own board it is
  simply set, and he can move it.
- **The GM may push one man** a question for what else he has.
- **Ten games on** the call is judged on what the man did since. It comes to the inbox and opens the next meeting, and it
  counts on the record of everyone who argued it. A training plan is judged after four weeks.
- **How a man leans** is hidden, and read out only after he has argued the same way in three of four calls or more.
- **Left to them**, the staff follow the man whose department it is, and never put anybody on waivers.
- Not built: a man who keeps being right does not yet carry more weight with the head coach; no line about routine moves.

Measure it with `staffRoom.harness.test.ts` (`SR_RUN=1`); photograph it with `scripts/dev/staff-meeting-snap.mjs`.

### Scouting, the war room and the owner, as built (2026-12-22)

Every argued meeting is one component now: `components/meeting/MeetingQuestion.tsx`, with `RankRuler.tsx` as its picture.

**Scouting** (`scoutRoom.ts`, `scoutRoomLines.ts`; `career.ts` from `scoutPanel`). At most two questions, from three kinds:
- *split*: two scouts far apart on a kid who can be drafted this summer. Back one, or send a third man for two weeks.
  Backing a scout moves the kid on our board for the rest of the draft year. The draft settles it.
- *look*: two kids seen by one scout each, one man free for two weeks. Our own board settles it when he is back.
- *pro*: two men on other clubs and a week of work, when there is no draft class to argue about. This is all the
  shipped fictional league has, since it has no junior or European leagues. The report settles it.
- Both his calls and his place in the room go on the scout's record. A lean is read out after three of four calls.

**War room** (`warRoomAsk.ts`). Splits, a scout's favourite, flags, sleepers and need against best available are argued;
an item nobody disputes stays a plain card, and an item with one answer is only information.
- The draft board counts only kids who will be in the coming draft (`inComingDraft`). Everybody ages before the class is
  drawn up, so a quarter of the old June board, plan included, could not be picked.

**The owner** (`boardRoom.ts`, `boardRoomLines.ts`; effects still in `boardMeeting.ts`).
- The GM puts up to two true things in front of him. Each demeanor listens to three kinds. One that lands is worth 2
  patience and makes a request for time easier; one that does not costs nothing, and he remembers which was which.
- A higher target buys patience or money, not both. What is promised goes in his book with the date.
- April's answer carries into September. Before, September reset it.
- Left to the assistant GM, he takes the number and promises nothing.

Measure with `scoutRoom.harness.test.ts` (`SC_RUN=1`, `SC_MOD=` for real rosters) and `boardRoom.harness.test.ts`
(`BR_RUN=1`); photograph with `scripts/dev/meeting-rooms-snap.mjs`.

### Deadline day, round 2, as built (2026-12-22)

Code: `deadlineDepth.ts` (the small trades and who calls the GM), `deadlineStory.ts` (why a deal happened and what it
changes for him), lines in `deadlineRoomLines.ts`, `career.ts` from `deadlineDepthTalks`, and `DeadlineDayScreen.tsx`.

- **The league trades at a real day's volume.** The day has a target of 16 to 24 deals in a 32-club league. When talks
  already under way fall short, contenders look for ordinary help: a depth man for a late pick, or his own spare part
  for theirs. Every one is a talk that opens, may fall apart (three in ten do), and settles through the same
  `executeAiAiDeal` and the same trade rules as any other. Nothing on the screen is decoration.
- **Each deal says why.** The buyer's need as the club's own depth chart has it, or the man it lost out on earlier that
  day; the seller's reason; and, only when true, what it changes for the GM: his need, a seller out of that position,
  what that position has gone for.
- **Seven to nine calls are planned, about ordinary men first**, and at most two about his best four. A call happens only if the
  club has a real need there and a package both sides could live with, so a day brings four to seven. At most four unprompted offers sit
  on the phone at once. A caller who gets his man elsewhere withdraws; one who is still short may raise once.
- **Two booked questions**, 8:00 and 11:30. A third comes only when a man he is watching is about to go.
- **The screen:** one strip has his needs, cap room, retained slots, what he has open, who is buying and who is
  selling. Only his own deal takes the whole screen. "Around the league" lists deals with their reasons and marks each
  rumour right or wrong. "Counter" opens the trade builder with the offer laid out, and the offer stays on the phone.
- **After the buzzer:** "What the day did", in at most six rows, each a count or a name from the day.
- Old saves held on deadline day open and play on; they have no target, so they get no extra trades that day.
- Not built: a picture of its own for the studio (it reuses the press-room still).

Measure it with `deadlineDay.harness.test.ts` (`DD_RUN=1`); photograph it with `scripts/dev/deadline-snap.mjs`.

### The playoff staff meeting, as built (2026-12-22)

Code: `playoffRoom.ts` (the questions, answers, habits and verdicts), `playoffRoomLines.ts` (every line),
`career.ts` from `maybeConvenePlayoffMeeting`, and `StaffBriefingScreen.tsx` with `LineupPicture.tsx`.

- **At most two a series.** One before Game 1, if the staff are split on something. One more when we have lost two in a
  row, or when the next loss ends the season (or it is Game 7), whichever comes first. No split, no meeting. One or two questions each.
- **Seven questions, each a lever the sim already had:** who is in net; whether a hurt man plays (his usual spot, a
  smaller job, or not at all); whether we match lines against their scorer; and who gets a place on a line, a pair, the first
  power play or in the lineup. A man with a concussion or an illness is never offered.
- **Hurt, in three answers.** Playing clears him with heavier legs (the existing play-through). The fourth line means
  fewer minutes, and the injury roll already goes by minutes, so that is less risk; he goes back up when the games are served.
- **The answer holds for the series.** The coach's nightly lines respect it. The matchup setting goes back to what it was
  when the series ends, unless the GM has changed it himself.
- **On the screen:** the series game by game across the top, and the lineup beside the argument. The lineup redraws for
  the answer he has his finger on, read off the sim, with every name opening the profile.
- **The verdict comes when the series ends,** in one mail: the result, then each decision, what the man did, and one
  voice from each side. When the games do not say, it says so. It counts on each man's record. The next round opens with it, the
  first meeting next spring looks back at it, and a man may remind the GM of a call he got right, once.
- A matchup is judged on our home games only, because the last change is ours nowhere else.
- Left to the staff, a hurt man never plays; otherwise the head coach's side wins. No mail about decisions he did not make.
- Two men who share a surname are called by their full names.
- Saves held on the old playoff meeting open on their old agenda, and its answers still work.

Measure it with `playoffRoom.harness.test.ts` (`PR_RUN=1`; `PR_SAVE` parks saves for `scripts/dev/staff-meeting-snap.mjs`).

## The loop at three speeds

| Speed | Loop | Example |
|---|---|---|
| Week | staff meeting, games, result | change the second pair, it holds, the coach trusts your eye |
| Season | scout, war room, draft night, camp | back Ogilvie at 118, he lasts, he shines at development camp |
| Career | hire, trust, record, keep or replace | Lind finds three gems in five years; you pay to keep him when Boston calls |

## Rules

- **Three questions** a meeting; the rest the staff handle and report.
- **Staff disagree in front of the GM** when their reads differ; disagreement is information.
- **No card per topic.** Decisions on the board, lines or desk the meeting opens beside it.
- **Every bet has a payoff line** written to the moment it resolves, naming who called it.
- **Truth to the sim:** every answer, bias and record comes from tracked data (game-writing skill: no invented
  causes, no raw ratings in prose).
- **Never punishing:** leaving a meeting early or delegating is fine; the staff run it on their own leanings,
  biases included.

## Pilot: the war room

1. The head scout's plan for each pick (from `DRAFT-PLAN-DESIGN.md`).
2. Three questions: "Why him?", "Who doesn't like him?", "What would [rival] do?", "Show me", asked of a chosen
   scout.
3. Bets: move names on the board; backing a scout's guy is recorded as backing that scout.
4. Payoffs: draft night (who went where, rivals' picks), development camp, the reveal two years on, first NHL games.
5. Records and learned reads on each scout's profile, shown back in next year's room.

Then the staff meeting (coach and analytics disagree over the lines), the scout meeting, the board meeting.

## Measures

- Meeting length: three questions and one or two bets, under two minutes for a GM who knows the screen.
- A scout's record after five drafts separates his lenses clearly (his hit rate on his bias type vs the rest).
- Prose audit: payoff lines specific and unrepeated.

## Motion and interactivity in meetings (Max, 2026-12-21)

Meetings are a room, not a form, and should move like one:
- **The room on screen:** staff faces around the table; the one talking lifts forward, the others react (a nod,
  a look away) when their read agrees or clashes.
- **Lines arrive like conversation:** each line types or slides in at reading pace; an interruption cuts in over
  the last one; the GM can click to skip ahead.
- **Questions as cards in hand:** the three questions sit as cards; spending one flips it, and the answer plays.
- **Disagreement made visible:** a split shows as two speakers facing off, with each one's take and the learned
  bias note under it.
- **Decisions on live objects:** the board, lines or roster open beside the room; moving a name animates and the
  staff react.
- **Payoffs as moments:** the next meeting opens on last week's call with a short reveal (result card, the staff
  member's face, his line).
- Same rules as the draft screens: snappy (under 300 ms) except reveals, reduced-motion respected, no audio,
  keyboard usable.
