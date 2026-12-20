# Off-ice storylines

Owner-approved 2026-12-14 ("story first" is the #1 priority: CK3-style emergent
narrative). Short multi-beat arcs on the GM's own club that start from a sim
fact, put a choice on his desk, pull a real lever, and come back weeks later
quoting his answer with its date.

## Where it lives

| Piece | File |
|---|---|
| Types, detectors, rate rules, every word, callback branches | `src/engine/story/storylines.ts` (pure) |
| Runner: pairs and arrivals, spawn, answer, lapse, callbacks, view | `src/engine/career/storylineRunner.ts` (pure over a narrow host) |
| Career wiring | `career.ts`: `storylineWorld`, `storylineHost`, `applyStorylineEffects`, `tickStorylineDay`, `watchStorylineArrivals`, `storylineList`, `getStorylines`; hooks in `respondToInteraction`, `expireStaleInteractions`, `step()`, the match-day tick, the snapshot |
| Views (additive) | `DashboardView.storylines?`, `PlayerProfileView.storylines?`, `CareerSnapshot.storylines?`, protocol `getStorylines` |
| UI | `components/Storylines.tsx`; Dashboard "Storylines" panel (only when one is live; hideable under Customize); player profile "Storylines" card |
| Tests | `src/engine/story/storylines.test.ts` |
| Fire-rate + prose harness | `src/engine/story/storylines.harness.test.ts` (`SL_RUN=1`) |

## The shape of every arc

1. **Trigger, from a sim fact.** Checked on regular-season match days. The
   daily roll (`SPAWN_CHANCE`) only decides which TRUE story gets told today;
   with no fact there is nothing to roll.
2. **Scene** on the GM's desk through the existing interaction machinery
   (inbox card, office, phone; `scene: true`, the right speaker), announced in
   the inbox. Two or three answers. Each does something real.
3. **Callback** weeks later: a news beat that measures what happened since the
   answer (his line, the save percentage, who has the net, whether he scored,
   whether he is still here) and quotes the answer back with its date. The
   arc then closes. Every state change is written to the chronicle
   (`kind: 'storyline'`), so biographies and Wrapped can find it.

## The arcs

| kind | Fact that triggers it | Who brings it | Answers → levers | Callback |
|---|---|---|---|---|
| contractYear (pressing) | final contract year, 15+ GP, points pace ≤ 62% of last season's (≥ 0.4 PPG then) | agent or coach | future here → morale, form, "backed" memory, agent holds a ~5% early-extension number for the season · just play (staff default) · "next 20 games are his negotiation" → determined men find form, others lose a little morale | 15 of his games later: did the pace come back |
| contractYear (thriving) | final year, ≥ 0.6 PPG and ≥ 130% of last season | agent or AGM | talk now → morale, ~4% early number · wait for July (default) | same |
| brokenRole | morale memory says scratched (≤ −6) or buried (≤ −4), morale ≤ 56, a real player | agent or player | back in the lineup tomorrow (real `dress` act) · find him a fit (trade block, open; Living Ledger `shopped`) · earn it (default) | 10 team games: playing / still sitting / traded |
| mentor | a 30+ veteran and a rookie (≤ 22, < 82 NHL games) on the same EV line or pair for 10 straight games | head coach | make it official (real Development Center mentorship: dev bonus) · let it happen (default) | 18 games: the rookie's line and his development direction |
| homeMove | an in-season arrival (trade or signing, from the roster watch) whose production since the move is under 45% of expectation after 5+ games (goalies: under .890) | player, coach or AGM | two days off (rest: fatigue down, form up) · club handles the move (default) · "we need you on the ice" (personality split) | 8 games: found his game or not |
| slumpStory | 12+ games without a goal for a scorer (expected ≥ 0.55 PPG), last goal dated | the beat writer (named, from the media cast) | back him on the record ("backed" memory) · challenge him publicly (personality split) · deflect (default) | the goal that ends it, with date and opponent, or 10 more dry games, quoting the GM back |
| hometownHero | an arrival born in the club's city | the press / business side | the pregame introduction · keep it quiet (default) | his first home game for the club: his line that night |
| goalieControversy | starter under .890 over his last 5–6 starts while the backup is 12+ points better on the season | coach, writer or AGM | ride the starter (default) · the backup has earned the net (real `makeStarter`) | 8 team games: held / switched and kept / still open |
| feud | (owned by `feudArc.ts`) | head coach | (feudArc.ts) | (feudArc.ts) |

The room feud already ran as its own arc (story audit 2026-10 §4). It is not
duplicated: `storylineList` folds the live feud arcs into the same panels.

## Rate rules (`storylines.ts`)

- one storyline scene awaiting an answer at a time, and only when the desk is
  clear of every other conversation;
- 14 days between spawns; at most 3 live (awaiting + running);
- at most 6 a season; a kind at most twice a season and 40 days apart; never
  the same man twice for the same kind in a season;
- a man already in a conversation, or hurt, is never a new story;
- variants come from the shared no-repeat ledger (`contentLedger`) through
  `selectVariant`, so a scene or callback never repeats inside a season while a
  fresh sibling exists. Each scene branch has 3 equal-specificity openings;
  each callback branch 2 (tested).

## Forgiving by design

- No answer is a trap: the worst any answer does is a few morale points or a
  missed chance (tested: no morale effect below −4).
- A scene left for the concern window (8 match days) **lapses to the staff's
  default** answer, with the receipt "You never answered, so <AGM> did: …".
  No cost: no residue, no memory, no morale hit. The autopilot answers like a
  GM (it varies its picks), and every answer is fair game.
- The callback names the AGM, not the GM, when the staff answered.
- A scene closed over the summer, or whose man was traded, ends quietly.

## Measured (autopilot, mentor on, 2026-12-14)

`SL_RUN=1 SL_SEASONS=3 SL_TEAMS=4 SL_VANILLA=1 npx vitest run src/engine/story/storylines.harness.test.ts --no-file-parallelism`
(report: `docs/autopilot/storylines-vanilla.md`; `SL_MOD=<database.json>` for the
community roster DB, `docs/autopilot/storylines-mod.md`).

| run | seasons | spawned | per season | per career-season | paid off with a callback |
|---|---:|---:|---:|---|---:|
| fictional league, 4 careers | 12 | 24 | **2.00** | 2–5 (cap 6) | 22 of 24 |
| NHL roster DB, 2 careers (rates before the last mentor trim) | 6 | 15 | **2.50** | 2–5 | 15 of 15 |

Per kind (fictional): contract year 0.25, mentor 0.58, new in town 0.50, slump
0.58, crease 0.08, wants a role 0, hometown 0 per season. On the NHL roster DB
the slump story leads (1.33 a season): real scorers go cold more often than
generated ones. Writing gates over every storyline and mentor string read:
0 AI tells, 0 unfilled slots, 0 undefined/NaN, 0 "1 points" plurals.

Two kinds never fired under the autopilot, and that is the autopilot, not the
rule: it dresses its best players (no scratches means no sore regular asking
for a role), and it rarely acquires a player born in the club's city. Both are
covered by detector tests and fire from a human GM's scratches and signings.

The mentor dominated the first tuning (1.33 a season, the same rookie offered
twice); it now fires once per rookie ever, needs 10 straight games together,
and pairs reset after 200 days.

## Not done

- No arc reads the heat ledger yet (a revenge-game arc would: the man who
  ended a teammate's season, coming back to town).
- Media claims (`MediaState.claims`) are not written by the slump arc; the arc
  quotes the GM itself, so the pundits' claim tracker never sees those lines.
- The hometown arc needs real birthplaces: it fires on the community roster
  database, rarely on the fictional league (generated hometowns seldom match a
  fictional club's city).
- Arcs are in-season only. Summer stories (a holdout at camp, an RFA who will
  not sign) would need the offseason tick.
