# What players want: one mind per man

Max, 2026-12-30: the game is too easy, and players should have deeper wants and thinking, so that a man you want back may
lean to the market, may not want to talk yet, or may say no. "Dynamic intelligence of a sort."

## The rule

There is one answer to "what does this man want, and what will he do": `src/engine/mind/mind.ts`. It is pure and has no
dice. The contract room, the June window, extensions, the AI clubs, the July market, no-trade consent, his own trade
request, the line on his page and the calls all read it, so he never says one thing in one place and does another elsewhere.

| File | What it holds |
|---|---|
| `src/engine/mind/mindTable.ts` | Every constant, with what it does. Tune here and nowhere else. |
| `src/engine/mind/mind.ts` | Goals, beliefs, memory, the pull each way, the stance, what would move him. |
| `src/engine/mind/mindWords.ts` | Every sentence. A line is picked by the fact that decided it. |
| `src/engine/career/mindDesk.ts` | Collects what he could have seen, keeps his memory in the save. |

## How a man thinks

1. **Goals** (eight): win a Cup, be paid, security, a bigger job, stay where he is, go home, the people around him, bet on
   himself. The order comes from his character, a private taste that never changes, his age, and what has happened to him
   (rings, injuries, years here, being blocked).
2. **Beliefs** (five): where the club is going, his place in the lineup, whether the GM's word is good, the people, what he
   is worth. Beliefs move towards what he can see, each at its own speed, so they can be out of date.
3. **Memory**: events that fade at different speeds. A broken promise fades slowest. A good spring counts as a bad one does.
4. **Who would call**: how many clubs he thinks would phone on July 1, from his place in the league, his age and his health.
   Something better elsewhere counts only as far as he thinks somebody will offer it. A fourth-line man few would call is
   afraid of July and takes the deal; a man everybody wants can afford to see it, and charges for not being settled.
5. **The pull**: for each goal, what he has here against what he could find. The sum is one number that no screen shows.
6. **Stance**: wants to stay, will listen, leaning to the market, does not plan to re-sign. It moves one step at a time and not more than
   one step down in three weeks. On top of it a man can say "not now" and say when. Once the season is over a man who would
   listen does not turn before July, and a man who leans away shows that instead of "not now", so the GM has had a sign.
7. **Price**: the same number moves his price. A man who wants to stay takes a little less. A man who does not costs more,
   and past a point no money a club could pay is enough.

Restricted men cannot walk. They take a short bridge deal, or ask out.

## What the GM can do

Ask him where he stands. Give him the job (or promise it and keep to it). Add a real player, or promise one by the next
deadline. Offer a no-trade clause. Sign his friend. Keep promises. Win. Pay over the odds. Or trade him in time.
Promises work less the more of them are open, and hardly at all with a man the GM has lied to.

A quiet man is a guess until somebody asks: the staff's order of his wants can be wrong.

## What reaches the desk

At most two "he has moved" notes a season (a man who has decided to go is always told), and one January note that names up
to three men worth talking to.

## Left on their own, on purpose

Retirement odds and the offer from a club at home (the mind reads the result), prospects choosing school or a contract
(`world/prospectChoice.ts`, they are not club men yet), development, and trades between clubs.

## Checking it

- `src/engine/mind/mind.test.ts`: twins, known shapes, ways round it.
- `src/engine/audit/wants.harness.test.ts` (`WA_RUN=1`): asks every club's men, before/after numbers.
- `src/engine/audit/wantsStories.harness.test.ts` (`WA_RUN=1`): life stories to read.
- Real figure used: of the league's top 90 forwards, 60 defencemen and 20 goalies aged 26 to 32, 11.4% were with another
  club the next season (2005-06 to 2023-24, 1,655 player-seasons, public NHL stats). Trades are included, so it is an upper
  limit for men who choose to leave.

## Numbers (fictional league, seeds 2029 and 7, four seasons each, 2026-12-30)

| | Before | After |
|---|---|---|
| Unrestricted star (80+) signs in June at his plain ask | 100% | 61% (another 20% or so for more money) |
| Regular (70-79) | 100% | 81% |
| Depth | 100% | 100% |
| Restricted | 100% | 91% |
| Good men aged 26-32 with another club next season (NHL 11.4%) | 9% | 11% |
| July 1 class a year, 75+ / 80+ | 13.5 / 6.9 | 19.9 / 9.8 |
| AI clubs' payroll in the last year, share of the cap | 96.2% | 95.5% |

A top-ten club asked at everybody's ask loses about 0.2 men of 70+ a summer for good and pays 5% or more over for about 0.75.

## The July market after this (2026-12-30)

Good free agents (74+) left without a North American club, by summer, three leagues, eight seasons (`src/engine/audit/lateMarket.harness.test.ts`):

| | Summers 1-3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|
| One-year deals only | 0 | 1-4 | 8-14 | 7-19 | 12-22 | 19-28 |
| With the price level | 0-1 | 0 | 0-1 | 0 | 0-2 | 0-3 |

- `PROVE_IT` (contracts.ts): a man still there two days after his decision day takes one year for less, from any club, the GM's too.
- `marketLevel` (economy.ts): once a year the asks of the best man for every seat are held against the ceilings and the room left. When they outgrow the money, every ask and the fair price in trades come down together. It reached about 0.7 in the later seasons of the one league measured; it never rises above 1.
- `rightsWhenUp`: a man in his last season is read as restricted or not for the day the deal ends.
