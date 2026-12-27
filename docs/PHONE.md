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
| A player's call as a conversation | `src/engine/phone/playerCall.ts`, `playerCallLines.ts` |
| Authored scenes told over the phone | `src/engine/phone/sceneCalls.ts` |
| Facts in, effects out | `career.ts`: `phoneWorld`, `applyPhoneEffect`, `tickPhone` |
| Screen / ringing strip | `PhoneScreen.tsx` / `PhoneCallOverlay.tsx` |

## Rules

- **Every line is a fact.** A story opens only on something that happened (an injury, a trade, a streak, a big night, a kept promise). A slot with no fact means the line is not picked.
- **Every answer does something:** morale, form, the room, a rival GM's or an agent's opinion of you, the board's trust or patience, a rested man, a practice week, a watched prospect, a real offer. The few that leave things alone are listed in `phone.test.ts` (`NEUTRAL`).
- **Silence is free.** A text you never answer closes by itself. Only a call you let ring out and never return costs a point or two with the man who called.
- **A question dies with its reason.** `stale.ts` holds one rule per story (a test fails if a new story has none). It runs every day before replies and clocks, and again when the GM opens the phone: he plays again, was traded, signed, was drafted, the streak ended, the game was played, the window shut. The talk closes with one last line where a person would send one, otherwise silently, and never costs anything. An answer already sent still gets its reply.
- **Volume:** about one contact a week. At least 3 days between two people (1 for a goodbye, a serious injury, a meeting with an old player, a series won), 8 between calls, two a week at most. While something big is on (`hotOf`: the last week before the deadline, the first days of July, a series, a run of five) it is 2 days, 4 between market calls, and three in any seven days at most. "Who may reach you" cuts it to work, or to what needs an answer. The assistant GM can take the calls and texts you who rang.
- **The board's offer to the GM** is one call per offer (`boardRing`), it stays readable in the owner's thread, and it leads to the GM Career screen, where it is answered. The summer desk only lists it as open.
- **Faces:** the game's portrait where the person has one; rival GMs and agents are invented people without a picture and get initials (a GM on his club's colour).
- **Memory:** an answer marked `keep` is stored with its date, and can be quoted ("You told me ... in November").
- **Own dice** (`PHONE_NS`): nothing here moves the main random stream, and nothing changes the club until the GM answers.

Talks that already existed stay where they were and also show here: trade questions to rival GMs, and what the assistant GM heard when he shopped a man.

## When a player calls

A player's concern (`PlayerInteraction`) is a call, and the call is a conversation. It lives in his thread; every way in (the ringing strip, his row, the news line, the office phone, "Have a word") opens the same one. `interaction.talk` holds what was said so far, so it can be left and picked up, and it is saved. A talk from an older save has none and simply starts from the top.

1. **He says his piece.** The message he already had.
2. **You may ask, once or twice.** What happened, what he wants from you, what the coach told him, how the room is, what his number is, what would change his mind. He answers from the sim: minutes a night, games dressed, the last five, the deal, the men ahead of him, the memory behind his mood. A hothead stands for one question, others for two, so you choose what to find out. A question can open an answer: the coach question opens a meeting with the coach, the trade question opens "what if you played more", the number opens an answer to the number.
3. **You answer, in your own words.** The same answers as before (promise, warm, straight, cold), written as speech, in an order that says nothing.
4. **He holds you to it.** A promise needs terms (by when). Warm words get "what does that mean?" from a man who is ambitious, angry, has heard them before or was let down. A straight answer gets "so what do I have to show?". A cold one gets "that's it?", and you can stand on it or take it back. You can still turn vague words into a promise here, or fail to and leave them vague.
5. **It ends in something:** a promise with a date, a no, a meeting with the coach, a trade look, or "let me think, I'll call you back". He names the days he will wait (a hothead two, most four, a pro six), once per talk.

The last answer goes through `respondToInteraction` with the old option id, so morale, promises, memories, escalation, the assistant GM and the autopilot work as they always did. The second beat can move morale by two points at most (`BEAT_MAX`). Letting it ring costs nothing; the eight-day rule is unchanged, except that a promised call back moves it.

**An old player's call** (`oldHand`) runs the same way. On July 1 a man who gave the club years may ring for a job; he is in no hurry and waits until opening night. You ask what job he wants, who he still knows in the room, whether he has tried anyone else. You offer a job you have a chair for (and say who makes room, if somebody does), then settle one season or more. **You can ring one yourself** from his page ("Call him about a job"): he may not be looking, so he can say no, once a season, and the no stands. The wrong job is not a no to every job. Both answers go through `answerOldHand` and `ringOldPlayer`, so who says yes has not changed.

**You ring a prospect.** In the summer a drafted kid weighs where to play next (In the System). Marking a club is the quick way; "Call him" is one proper call a summer. You may ask one thing (what he is weighing, what worries him, how he feels about the club), name a place, and give one reason. Only reasons that are true of that place against his favourite are offered (ice, level, school, home, his team, a light kid's body). Then he says yes, says no and why, or asks for something. A promise (a first contract by June 1, a scout to see him before New Year, a place at development camp) goes in the promise ledger with its date, one open promise to a man. The host judges with the same scores the summer settles on, so what he says on the phone is what he does. A kid who wants college is never argued out of it, and a signed one has no college offers. Kept or broken, he listens to you more or less next time; a broken one costs a little with the other kids for two years.

**In your office, same view, no ringing:** the coach about two men who cannot stand each other, a storyline knock on the door, a reporter with a question, and the authored scenes that are told rather than spoken. These keep their own written answers, because each answer has its own consequence; you can still ask your assistant what he would do and how the man is doing before you give one, or ask for time.

**An authored scene that is a call** has a row in `sceneCalls.ts`: his opening in his own words, what you may ask, and your words for answers the scene only names. It keeps every answer and every consequence it had. An agent's or the owner's is a call in his own thread. A scene without a row happens in your office. To move one to the phone, give it a row.

The inbox never asks. It shows who is waiting and the last talk, each with a link to the thread.

To add a story: a pool per message in `lines.ts` (three or more per state), an entry in `STORIES`, a rule in `STALE`, a reason in `reasons()` or a topic in `topicsFor()`. `phone.test.ts` checks the rest.
