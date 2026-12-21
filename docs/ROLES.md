# Roles and duties: the GM's line-building lever

Owner ask (Max, 2026-12-20): let the GM change a player's role (make a playmaker a sniper, a two-way man a power forward, a winger an enforcer), make it change how the team plays and what it wins, balance it by measurement, retune line chemistry so it says why, and let players push back or refuse.

## What the GM can do

- **Role** for every skater in his organisation. Forwards: sniper, playmaker, two-way forward, power forward, grinder, enforcer. Defence: offensive D, puck-mover, two-way D, shutdown D. His **natural role** is the archetype his ratings already read as (`classifyArchetype`), and it is the default.
- **Duty** on top: attack, support (the default), defend.
- Where: the Role & Duty card on the player profile (role list with fit pips, duty buttons), and on the Tactics board through the role chip on each line token (▾) or a right-click on the token. Each line row says in one plain line **why** the chemistry is what it is, and offers the **best single role change** as a one-click fix (only suggested at a fit of 3/5 or better).
- **Fit**: natural = 100 (5/5). Any other role scores `100 − 4 × (gap between his natural role score and this role's score)`, shown as 1–5 pips and a word (good fit, can play it, a stretch, wrong job). Off-role play costs up to 7% on his skill composites (`fitMultiplier = 1 − 0.07 × (1 − fit/100)`).

AI clubs keep natural roles. The best build the optimiser can find is worth only about 2.5 points a season over natural roles (table below), so a natural lineup is already close to the best one and AI clubs lose almost nothing. The lever is the GM's edge for tinkering, not a cliff the AI falls off.

## How it plays

The role is read **relative to his natural role**. A player left untouched has exactly the neutral shape and no composite change, so default careers are byte-identical apart from the chemistry band change below.

| | Quick sim (AI games) | Agent engine (your games) |
|---|---|---|
| Role | shot share, assist share, hits, blocks, penalty and fight shares (`roleShape`) | carrier shoot / pass / carry / deke weights, net-front vs high spot choice, D pinch depth, hit appetite, who acts as the enforcer |
| Duty | attack: +3% scoring, +4% playmaking, −4% defensive zone / blocking; defend: the reverse, with a smaller offensive cost. Net-front pull and pinch depth also move. | same composites, plus the spot and pinch shifts |
| Fit | up to −7% on skills off-role | same |

Code: `src/engine/league/roles.ts` (fit, shape, resolver layer, one-swap fix), `roleTalk.ts` (reactions), `archetypes.ts` (chemistry with reasons), `career.ts setLineRole`, `quickSim.ts`, `agent/brain.ts`, `agent/physical.ts`, `agent/fight.ts`. Both sims stay seeded and deterministic (`roles.test.ts`).

## Chemistry retune

Line and pair chemistry now read the **set** role and duty (`lineRoleOf`): three snipers, three grinders, all three on attack, both D jumping, or nobody going to the net cost chemistry. A feeder with a shooter, a big body making room, or one D who goes with one who stays add to it. Every result carries its main reason (`why`), shown on the Tactics line row.

The old band was 0.97–1.03 on the unit's composites. Measured, a ±3% swing made the best role build worth only about 1 point a season over natural roles, too little to feel. It is now **0.95–1.05** (`SYNERGY_RANGE`, `UNIT_MULT_RANGE`). League totals did not move (table below). This widens a sim lever, not a test bound. The only tests changed are the ones that pinned the old band itself (archetypes.test, phase0.test), and they now read the constant.

## Players react

Moving a man **up** the pecking order (by `ROLE_PRESTIGE`: sniper / playmaker / offensive D 5, power forward / puck-mover 4, two-way / shutdown 3, grinder 2, enforcer 1) pleases him (+3 morale, once a season). Sideways is accepted. Moving him **down** builds pushback from the size of the step, star status, age 30+ (more at 33+), a contract year, low professionalism, ambition and a bad fit. Professionalism and youth (23 and under) take it away. One deterministic roll per player, season and role:

- **accepts**: done.
- **talk**: an inbox card. *Explain* usually brings him round. *Make it an order* applies it with a small morale cost (none for a pro). *Leave him* keeps his role and he appreciates it (+1).
- **refuses**: his role stays. Ask again the same season and it becomes an **order**: applied, −6 morale and a "roleForced" grudge in his memory that fades. Players aged 23 or under never refuse outright; they ask for a talk instead.

Nothing fires for autopilot or AI clubs, and nothing happens unless the GM moves a player.

Measured over every skater in three generated leagues (all role moves, 16,224 asks):

| move | accepts / pleased | talk | refuses |
|---|---|---|---|
| up the pecking order | 100% pleased | 0 | 0 |
| sideways | 100% | 0 | 0 |
| down 1 step | 82% | 14% | 4% |
| down 2 steps | 71% | 22% | 7% |
| down 3+ steps | 44% | 43% | 13% |
| down, age ≤ 23 | 83% | 17% | 0% |
| down, age 24–29 | 61% | 28% | 12% |
| down, age 30+ | 47% | 38% | 15% |
| down, a star (rated 76+) | 45% | 37% | 19% |
| all asks | 84% | 12% | 4% |

## Balance (measured)

Harness: `src/engine/audit/roleAudit.harness.test.ts` (gated `ROLE_AUDIT=1`; `roleLab.ts` runs mirror matchups, one side changed). Points = goal difference turned into standings points over 82 games. The control arm (no roles on either side) carries the mirror's seat bias, so read the arms **relative to control**.

### Quick sim, 1,200 games × 3 rosters, final settings (band 0.95–1.05)

| arm (changed side vs untouched copy) | pts/season | vs control | league G / S / H / pen per team-game |
|---|---|---|---|
| control (no roles) | +2.1 | 0 | 3.14 / 31.0 / 22.8 / 3.76 |
| best-built (optimiser, 3/5+ fits) | +4.7 | **+2.5** | 3.16 / 30.9 / 22.8 / 3.81 |
| one goes, one stays (duties only) | +3.6 | +1.5 | 3.17 / 31.1 / 22.8 / 3.77 |
| everyone defend | +0.5 | −1.7 | 2.98 / 30.1 / 22.8 / 3.72 |
| everyone attack | −1.3 | −3.5 | 3.31 / 31.9 / 22.8 / 3.71 |
| top line all snipers | −1.8 | −4.0 | 3.11 / 30.9 / 22.8 / 3.75 |
| top line all snipers vs best-built top line | −2.4 | | |
| random roles + duties | −3.6 | −5.7 | 3.09 / 30.8 / 22.8 / 3.77 |
| all forwards snipers | −7.2 | −9.3 | 3.08 / 30.9 / 22.8 / 3.65 |
| badly built (3/5+ fits, worst chemistry) | −13.5 | **−15.6** | 3.07 / 30.9 / 22.9 / 3.79 |
| all forwards enforcers | −17.1 | −19.3 | 3.08 / 31.0 / 22.8 / 4.23 |
| best-built vs badly built (head to head) | **+18.1** | | |

- (a) **No dominant assignment.** Stacking (all snipers, all attack, all enforcers) loses. Only a balanced, well-fitted build wins, and by a modest +2.5.
- (b) **A well-built line measurably beats a badly built one**: +18 points a season head to head (95% CI about ±2).
- (c) **League totals stay inside the calibration bands** (agentSim.test: goals 3.067 ±25%, shots 30.0 ±20%, hits 22.79 ±30%, penalties 3.717 ±35%) in every arm, the extremes included (everyone-attack goals 3.31 = +8%; all-enforcer penalties 4.23 = +14%).
- (d) **Default careers unchanged**: untouched players get the neutral shape and their composites untouched. The only default-path change is the wider chemistry band. Control totals at the old and new band: G 3.13 → 3.14, S 30.9 → 31.0, H 22.8 → 22.8, pen 3.74 → 3.76 (noise).

Per-player swaps (quick sim, per game, vs his natural role): a sniper made a playmaker takes about 35% fewer shots and earns about 40% more assists, and the reverse holds. A skill forward made an enforcer hits 60–150% more and takes 70–90% more PIM. A two-way forward made a power forward on attack shoots 16–34% more, hits more and blocks less. A D made offensive D shoots 23–29% more. A D made shutdown shoots 22–41% less and blocks 15–38% more.

### Agent engine (your games)

40 games × 1 roster per arm (an agent game takes several seconds, so this is a direction check, not a precision one; 95% CI about ±20 points):

| arm | pts/season | vs control | league G / S / pen per team-game |
|---|---|---|---|
| control (no roles) | +5.5 | 0 | 3.63 / 34.2 / 3.64 |
| all forwards snipers | +0.7 | −4.8 | 2.76 / 31.7 / 3.64 |
| everyone attack | +5.5 | 0 | 3.53 / 32.2 / 3.58 |
| best-built vs badly built (head to head) | **+17.8** | | 2.83 / 31.9 / 4.03 |

The agent engine agrees with the quick sim in direction and size: best vs worst build is worth about 18 points a season, and stacking snipers costs. Goals, shots and penalties stay inside the bands. The harness's agent arm does not count hits (it reads 0), so the hit checks come from the quick sim and from `agentSim.test.ts`.

## Old saves

`lineRole`, `duty`, `roleRefusal` and `roleMoodYear` are optional fields on `Player`. A save without them loads with every player in his natural role (`lineRole.test.ts`). The views, protocol and worker additions are additive only (`setLineRole` request, `lineRole` response, `LineRoleView`, `LineSynergyView.why/fix`).

## Open

- AI coaches could set roles for injuries or to cover a missing sniper; not done, because natural roles are already near-optimal.
- The talk card uses the generic interaction card; it has no special art.

## Learning a role by playing it (2026-12-20, Max)

A player gets better at a role he plays, but only as far as his skills let him.

- Each regular-season game in a GM-set role that is not his natural one counts (`Player.roleGames`).
- His fit there = his rating fit + learned points. The learned points close the gap to 100 along
  `1 − e^(−games·pace/40)`, up to a share set by the rating fit's stars:
  5★ 100%, 4★ 75%, 3★ 50%, 2★ 25%, 1★ 8%.
- Pace: ×1.25 at 23 or under, ×0.8 at 31+, and adaptability (1–20) scales it 0.775–1.25.
- A good fit plays a role like his own within about a season. A man who can't shoot, played as
  a sniper for a career, tidies up at most a star and never reaches a sniper's fit (score 66+).
- Fit always starts from his current ratings, so a shot that develops raises the ceiling.
- The role picker shows games played in each role. Tests: `src/engine/league/roleLearning.test.ts`.
