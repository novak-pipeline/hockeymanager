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
| What the screen reads | `src/engine/phone/view.ts` |
| Facts in, effects out | `career.ts`: `phoneWorld`, `applyPhoneEffect`, `tickPhone` |
| Screen / ringing strip | `PhoneScreen.tsx` / `PhoneCallOverlay.tsx` |

## Rules

- **Every line is a fact.** A story opens only on something that happened (an injury, a trade, a streak, a big night, a kept promise). A slot with no fact means the line is not picked.
- **Every answer does something:** morale, form, the room, a rival GM's or an agent's opinion of you, the board's trust or patience, a rested man, a practice week, a watched prospect, a real offer. The few that leave things alone are listed in `phone.test.ts` (`NEUTRAL`).
- **Silence is free.** A text you never answer closes by itself. Only a call you let ring out and never return costs a point or two with the man who called.
- **Volume:** at least 3 days between two people getting in touch (1 for a trade goodbye, a serious injury, a meeting with an old player), 8 between calls. "Who may reach you" cuts it to work, or to what needs an answer. The assistant GM can take the calls and texts you who rang.
- **Memory:** an answer marked `keep` is stored with its date, and can be quoted ("You told me ... in November").
- **Own dice** (`PHONE_NS`): nothing here moves the main random stream, and nothing changes the club until the GM answers.

Talks that already existed stay where they were and also show here: trade questions to rival GMs, what the assistant GM heard when he shopped a man, and calls from players (including a man who is retiring). All of them can be answered on the line.

To add a story: a pool per message in `lines.ts` (three or more per state), an entry in `STORIES`, a reason in `reasons()` or a topic in `topicsFor()`. `phone.test.ts` checks the rest.
