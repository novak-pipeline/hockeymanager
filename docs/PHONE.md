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

Talks that already existed stay where they were and also show here: trade questions to rival GMs, what the assistant GM heard when he shopped a man, and calls from players (including a man who is retiring). All of them can be answered on the line.

To add a story: a pool per message in `lines.ts` (three or more per state), an entry in `STORIES`, a rule in `STALE`, a reason in `reasons()` or a topic in `topicsFor()`. `phone.test.ts` checks the rest.
