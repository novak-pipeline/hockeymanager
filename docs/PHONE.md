# The phone

One phone. A thread per person, calls that are a conversation, and a memory of what was said.

| Part | File |
|---|---|
| Shapes, calendar helpers | `src/engine/phone/types.ts` |
| Every line (pools) | `src/engine/phone/lines.ts` |
| How each person types | `src/engine/phone/hands.ts` |
| Who can say what, what it changes | `src/engine/phone/stories.ts` |
| Opens, answers, delays, lapses | `src/engine/phone/desk.ts` |
| Who has a reason today, volume, the phone book | `src/engine/phone/scan.ts` |
| When a question is over | `src/engine/phone/stale.ts` |
| What the screen reads | `src/engine/phone/view.ts` |
| A player's call as a conversation | `src/engine/phone/playerCall.ts`, `playerCallLines.ts`, `callVoice.ts` |
| You ring a prospect | `src/engine/phone/prospectCall.ts`, `prospectCallLines.ts` |
| Authored scenes told over the phone | `src/engine/phone/sceneCalls.ts` |
| Rules you give your coach | `src/engine/career/coachDesk.ts`, laid over the lines by `src/engine/league/lineupRules.ts`, wording in `src/engine/phone/coachRules.ts` |
| Why he set the lines that way | `src/engine/career/coachLines.ts`, the sums in `src/engine/league/lineupWhy.ts`, wording in `src/engine/phone/coachWhy.ts`, `CoachWhy.tsx` |
| Facts in, effects out | `career.ts`: `phoneWorld`, `applyPhoneEffect`, `tickPhone` |
| The rules list and its pickers (phone and Tactics) | `CoachRules.tsx` |
| Screen / the call on it / ringing strip | `PhoneScreen.tsx` / `PhoneCallStage.tsx` / `PhoneCallOverlay.tsx` |

## Rules

- **Every line is a fact.** A story opens only on something that happened (an injury, a trade, a streak, a big night, a kept promise). A slot with no fact means the line is not picked.
- **Every answer does something:** morale, form, the room, a rival GM's or an agent's opinion of you, the board's trust or patience, a rested man, a practice week, a watched prospect, a real offer. The few that leave things alone are listed in `phone.test.ts` (`NEUTRAL`).
- **Silence is free.** A text you never answer closes by itself. Only a call you let ring out and never return costs a point or two with the man who called.
- **A question dies with its reason.** `stale.ts` holds one rule per story (a test fails if a new story has none). It runs every day before replies and clocks, and again when the GM opens the phone: he plays again, was traded, signed, was drafted, the streak ended, the game was played, the window shut. The talk closes with one last line where a person would send one, otherwise silently, and never costs anything. An answer already sent still gets its reply.
- **Volume:** about one contact a week. At least 3 days between two people (1 for a goodbye, a serious injury, a meeting with an old player, a series won), 8 between calls, two a week at most. While something big is on (`hotOf`: the last week before the deadline, the first days of July, a series, a run of five) it is 2 days, 4 between market calls, and three in any seven days at most. "Who may reach you" cuts it to work, or to what needs an answer. The assistant GM can take the calls and texts you who rang.
- **The board's offer to the GM** is one call per offer (`boardRing`), it stays readable in the owner's thread, and it leads to the GM Career screen, where it is answered. The summer desk only lists it as open.
- **Faces:** the game's portrait where the person has one; rival GMs and agents have portraits from the built-in pack too (`deskMen` in career.ts; a new GM is a new face). Initials only where the pack is missing.
- **Memory:** an answer marked `keep` is stored with its date, and can be quoted ("You told me ... in November").
- **Own dice** (`PHONE_NS`): nothing here moves the main random stream, and nothing changes the club until the GM answers.

Talks that already existed stay where they were and also show here: trade questions to rival GMs, and what the assistant GM heard when he shopped a man.

## Your coach: standing lineup rules

Max, 30 Dec: "i want ability to contact my coach on my phone to either set lineup rules (like always keep xyz here)". Optional: a career without rules plays the same days as before (tested).

- **Kinds:** on a line or pair, two men together or apart, dresses every night, sits until you say, a kid's minutes (no lower than the third line or second pair), on or off the power play and penalty kill, a goalie's share of the starts, the second night of a back to back. Six at most.
- **Obeyed** by everything that sets your lines: the daily preparation, the weekly rebuild, a repair after an injury, "Ask the coach to set lines", and in both line-management modes. The rules go on last. Tonight's goalie is put first in `setBenchPlans` with `Team.starterSet`, so the quick sim and the watched game start the same man. In the playoffs the starter plays every night whatever his share.
- **What he says** is measured: the rule is tried on a copy of the board, and he compares the man with the one who makes way in the sum his own lineup is built on. About even: he agrees. Worse: he warns. Much worse, or two men who don't speak: he argues once, and does it if you insist. That costs some of his trust, and a coach who trusts you little argues sooner. He takes no order without saying why (list full, two orders that contradict, the man is on the farm).
- **Pauses and ends:** hurt, away or on the farm stops a rule and he writes; it starts again by itself. Traded or gone ends it. A board you draw yourself that breaks a rule ends it at the next day: your last word counts.
- **Ten games on** he says so when a rule went plainly badly (and offers to drop it), or admits it when one he argued against went well.
- **Saved** in `PhoneState.coach`; absent on old saves.

## Your coach: why these lines

Max, 30 Dec: "asking him to explain his reasoning for what he does after ask the coach to set lines is hit". `coachSetLineup` writes its sums down while it decides (`LineupTrace` in `lineupWhy.ts`; writing them changes nothing, tested), and `career/coachLines.ts` reads the reason out of them: the part of the sum without which the other man would have had the spot. Wording in `coachWhy.ts`. No reason is made up afterwards.

- On Tactics a panel opens after "Ask the coach to set lines": who moved from where to where, "Why?" on each and on any man, and "Undo his lines". The same question works in his thread.
- When two men are about even in his book (`CLOSE_CALL`) he names the other one. You can have that man for the next game only (a rule with `untilGp`, gone after it, and his own lines come back) or from now on (a standing rule).
- A spot that is your rule, a staff meeting's decision, a feud you split or a board you drew is said to be that.
- The last set is kept in `PhoneState.lines`. Undo lasts until another board is saved and is not in the save.

## You call your coach

Max, 30 Dec: "if we want to propose a different system, and any other thing you think might be useful". Buttons in his thread (`coachCalls.ts` words, `career/coachTalk.ts` counts).

- **The system.** He names how many of the men who dress are better or worse in what you play now, and the same for the one you propose, from the multipliers both sims use. Then: from the next game; every other game for six and then for good; five games on trial, after which he writes with the true results and you keep it or go back (board and sliders as they were); or leave it. Switching when he says it makes us worse costs some of his trust. **There is no learning curve:** the sims have none, so he does not claim one. A trial that the season cuts short goes back.
- **Who has earned more ice** (last five games against the man one line up; "move him up" makes a standing rule), **who is struggling and why** (tired, back from injury, unhappy, wrong role, wrong system, or he says he has no reason), **what we are missing** (the club's own needs), **who he would call up** (against the weakest man who dresses).

## You call a player

Any man on the roster, on the farm, or signed and still with his junior team: from the contacts, his page or the right click ("Call him"). Words in `manCalls.ts`, facts in `career/manDesk.ts`.

- **You ask:** how he is, his ice, his body, who he likes to play with, the room, what matters in his next deal. **You ask of him:** extra practice, looking after a kid, another role, a word with a team-mate who is down, a better game after a bad one.
- **How much he says** goes by what he remembers of you, his loyalty, his years here and his nature (`openness`). A wary man says little. A proud man says he can play when he is worn out.
- **The room** is as he sees it: a friend who is down first, then a quarrel, his own side of his own.
- **No farming:** the same question within three weeks (`MAN_AGAIN`) gets "nothing new" and has no answers to give. Effects are one to three points.
- **What he told you** is kept on his page with the date (`PhoneState.told`).

**Remind me about him** (beside any thread): the assistant GM brings him up on that day, with a button to the thread (`PhoneState.remind`).

## Tidy

Contacts are in groups that fold and stay folded (this computer). A row says who he is, where he plays and the one thing worth knowing today: waiting for you, hurt, unhappy, contract up. Somebody you can do nothing with is grey, with the reason. The thread list has who waits for you first, then what you pinned, then the rest by date. Putting a thread away hides it until something new comes; nothing is deleted. One search covers both sides.

## When a player calls

A player's concern (`PlayerInteraction`) is a call, and the call is a conversation. It lives in his thread; every way in (the ringing strip, his row, the news line, the office phone, "Have a word") opens the same one. `interaction.talk` holds what was said so far, so it can be left and picked up, and it is saved. A talk from an older save has none and simply starts from the top.

Short, and alive (Max, 27 Dec: "i dont like how calls from players just take you to the inbox and make you pick one of 4 responses", then "something like that but not boring"):

1. **He speaks.** A hello with his last game in it when there was one, then what he rang about, in his own way of talking.
2. **You may ask one thing**, from two (what happened, what the coach told him, his number, the room). Some calls have no room for a question, and in some he only wants to be heard: `CallShape` is `ask`, `answer` or `talk`, and two calls in a row are never the same shape.
3. **You answer**, warm, straight, cold, with a joke, or with a promise, in an order that says nothing. A joke lands on a joker, on most rookies, and on the others after a good night. Landed, it counts as warm; flat, as straight, with a point off.
4. **He reacts, and that is the end.** He laughs, goes quiet, snaps, sighs or hangs up on you (`act` on the line). The reason is always in the sim: his nature, how the answer sat with him, what you told him before. Now and then he lets something true slip.

It goes on only when something is at stake: a promise (what, and by when) or a man who wants out.

**Five voices** (`callVoice.ts`): a hothead (temperament 7 or lower), a proud veteran (32 and up), a nervous rookie (21 and under), a quiet pro, a joker. Every opening and reaction pool has three lines or more for each of them. To add a subject, give it a row in `MATTER_POOL` for all five; a subject without one uses the message he came with.

**Good news** (`kind: 'good'`): a first goal, the first game back after ten or more missed, the 200th, 300th... game for the club. Three a season at most, never two in three weeks. It uses the same clock and limits as the scenes, and the next scene waits twice as long after one, so it takes a place instead of adding one. Not picking up costs nothing.

**A promise is about him and has a day on it.** More ice by a date; five games next to a named man on a better line (`beside`); one of the next three starts for a goalie (`net`); a place in the lineup most nights; not traded before the deadline. Each is counted by the game. You can offer less than he asked for: he takes it, or asks once more, and a hothead would sooner have nothing. Your word without a day is no promise: he says so, and nothing goes in the book. One open promise to a man. When its day is close he writes (`near`), when it is kept he writes and says what you did (`kept`), and when it is broken his next call quotes your words and the day you said them. The cost of a broken one is what it always was.

The answer goes through `respondToInteraction` with the old option id, so morale, promises, memories, escalation, the assistant GM and the autopilot work as they always did. How the talk itself went moves morale by two points at most (`BEAT_MAX`). "I'll call you back" is there once per talk: he names the day he stops waiting. Letting it ring costs nothing; the eight-day rule is unchanged, except that a promised call back moves it.

**The call view** (`PhoneCallStage.tsx`): his face large and ringing, pick up or let it ring, then a clock, his lines one at a time (a click hurries him), your answers, and the line going dead. It stays up until you put the phone down. The strip only rings; Answer opens this view. While a call fills the Phone page the strip stays away, so nobody rings twice and the next man waits until you put the phone down.

**An old player's call** (`oldHand`) runs the same way. On July 1 a man who gave the club years may ring for a job; he is in no hurry and waits until opening night. You ask what job he wants, who he still knows in the room, whether he has tried anyone else. You offer a job you have a chair for (and say who makes room, if somebody does), then settle one season or more. A job the staff budget cannot carry is not offered twice on the same call. **You can ring one yourself** from his page ("Call him about a job"): he may not be looking, so he can say no, once a season, and the no stands. The wrong job is not a no to every job. Both answers go through `answerOldHand` and `ringOldPlayer`, so who says yes has not changed.

**You ring a prospect.** In the summer a drafted kid weighs where to play next (In the System). Marking a club is the quick way; "Call him" is one proper call a summer. You may ask one thing (what he is weighing, what worries him, how he feels about the club), name a place, and give one reason. Only reasons that are true of that place against his favourite are offered (ice, level, school, home, his team, a light kid's body). Then he says yes, says no and why, or asks for something. A promise (a first contract by June 1, a scout to see him before New Year, a place at development camp) goes in the promise ledger with its date, one open promise to a man. The host judges with the same scores the summer settles on, so what he says on the phone is what he does. A kid who wants college is never argued out of it, and a signed one has no college offers. Kept or broken, he listens to you more or less next time; a broken one costs a little with the other kids for two years.

**In your office, same view, no ringing:** the coach about two men who cannot stand each other, a storyline knock on the door, a reporter with a question, and the authored scenes that are told rather than spoken. These keep their own written answers, because each answer has its own consequence; you can still ask your assistant what he would do and how the man is doing before you give one, or ask for time.

**An authored scene that is a call** has a row in `sceneCalls.ts`: his opening in his own words, what you may ask, and your words for answers the scene only names. It keeps every answer and every consequence it had. An agent's or the owner's is a call in his own thread. A scene without a row happens in your office. To move one to the phone, give it a row.

The inbox never asks. It shows who is waiting and the last talk, each with a link to the thread.

To add a story: a pool per message in `lines.ts` (three or more per state), an entry in `STORIES`, a rule in `STALE`, a reason in `reasons()` or a topic in `topicsFor()`. `phone.test.ts` checks the rest.
