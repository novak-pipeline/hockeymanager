# Roles and duties: the GM's line-building lever

Owner ask (Max, 2026-12-20): let the GM change a player's role (make a playmaker a sniper, a two-way man a power forward, a winger an enforcer), make it change how the team plays and what it wins, balance it by measurement, retune line chemistry so it says why, and let players push back or refuse.

## What the GM can do

- **Role** for every skater in his organisation. Forwards: sniper, playmaker, two-way forward, power forward, grinder, enforcer. Defence: offensive D, puck-mover, two-way D, shutdown D. His **natural role** is the archetype his ratings already read as (`classifyArchetype`), and it is the default.
- **Duty** (attack, support, defend): retired as a GM setting 2026-12-21 at Max's ask. Pushing or protecting is situational in the game, and both engines already do it from the score and the clock (the trailing team pushes, the leader protects). `effectiveDuty` reads support for everyone; a duty in an old save changes nothing and is cleared if the GM touches his role. The duty code paths (`DUTY_SHIFT`, `DUTY_PROFILE`, the chemistry duty reasons) stay in place but are unreachable.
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

The off-role cost is half of the System Fit verdict on the profile and the lines board
(docs/COUNTERS.md section 4, "Where the GM sees it").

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

## Coach-built lines (2026-12-21, overnight item 3)

Max saw coach-built lines read "Poor chemistry: Nobody to finish". Measured over six generated leagues (192 clubs) and the real-roster mod (32 clubs): **both** the read and the builder were wrong. Harness: `src/engine/audit/lineChemAudit.harness.test.ts` (`LC_RUN=1`, `LC_SEASON=1` for a season, `AP_MOD_DB=` for the mod).

**Who can finish.** Both sims score off the scoring composite read against the league (quick sim: finish = scoring / league average, shooter pick weighted on scoring; watched engine: the sniper persona past a league-relative bar). The old read only counted a sniper or power-forward *label*, so a playmaker with a 30-goal shot was "nobody to finish". A finisher is now a forward whose scoring sits in the top 37% of his league's dressed forwards (`finishBarOf`, `isFinisher`; a sniper or power forward, GM-set or natural, counts 5 points lower). 37% is the real NHL's: 2015-25, a club's top nine hold 3.7-4.7 forwards on a 20-goal pace (median third-best pace 24-28 goals), 92% of clubs have three or more. The bar is 60-61 in generated leagues and 78 in the mod.

**Before** (old read and old builder; "no finisher" uses the rule above):

| | generated, coach lines | mod, coach lines |
|---|---|---|
| top-9 lines reading "Nobody to finish" | 21.0% | 18.8% |
| ...of those, a finisher was on the line | **57.9%** | **61.1%** |
| top-9 lines with no finisher | 13.2% | 19.8% |
| ...avoidable (same 12 held 3+ finishers) | **11.6%** | **15.6%** |
| poor chemistry L1 / L2 / L3 / L4 | 33 / 40 / 48 / 54% | 41 / 44 / 44 / 47% |
| clubs whose 12 hold <3 finishers | 6/192 | 2/32 |

Other poor-chemistry reasons on coach lines, L1/L2/L3/L4: generated `noRetriever` 27/14/13/8%, `twoSnipersSoft` 16/11/9/6%, `slow` 0/0/3/34%, `noFeeder` 0/4/12/18%, `twoGrinders` 0/1/3/13%; mod `noRetriever` 66/44/13/3%, `twoSnipersSoft` 28/28/13/3%. The old builder filled lines by overall alone (best centre with the two best wings), so it stacked like with like.

**Fix.**
- The read (`lineSynergy(forwards, { finishBar })`): "Nobody to finish" only when no man on the line can finish and none shoots for a living. A sniper or power forward whose finish is short of the league's reads "{name} shoots first, but the finish is thin" (−9). A line of two or more grinders, enforcers or two-way men with no finisher reads "Checking line: hard to play against, short of goals" (−6, not −12). "Three passers, nobody shoots", "All grit, no finish" and "Two grinders lean on one scorer" only fire when they are true. The career passes the league bar (`Career.leagueFinishBar`, read fresh from the lines so a loaded save sims the same) to the Tactics read, the staff-meeting chemistry finding and the sim resolver (`storyResolve`), so what the screen says is what both sims feel.
- The builder (`arrangeForwardLines`, inside `coachSetLineup`): starts from the depth order and swaps centre for centre and wing for wing between lines while the lineup gets better: each line's skill weighted by its ice (1 / 0.82 / 0.66 / 0.45) times its chemistry multiplier and the coach's system fit, minus a large cost for a top-nine line without a finisher, plus a small pull of checkers to the fourth line. It reads the roles and duties the GM set (`lineRoleOf`). Dressing, injuries, rest and repair (`repairLines`, its move-up) are unchanged and run after.
- One builder for the whole league: AI clubs were rebuilt weekly by their coach while the GM's club kept its opening lines. Now the GM's club is rebuilt weekly too while its lines are the coach's (`coachOwnsLines`: 'coach' mode and the GM took the coach's lines as they came, or never set any); the rebuild keeps a feud pair the GM split apart. A board the GM drew himself is never touched. Saved additively; an old save with a GM board keeps it.
- Opening lines: every head coach (the GM's included) sets his club's lines when a career starts and when a new season begins, instead of the generator's overall-order lines.
- Found on the way (`aiTradeProperties.test.ts` went red on the changed trajectories): an AI deal agreed days earlier could still close after injuries or other moves had thinned the seller to four D, breaking the rosterShort floor the GM is held to. `leagueDealStillValid` now lets such talks fizzle (F 8 / D 4).
- Also found (`deadlineClock.test.ts` save/reload went red): four day-keyed caches (production reads, skater-core ranks, pick-slot ranks, and the asks built on them) did not notice deadline-day trades made by the clock, so a GM who saved after a trade saw different asks and pick slots than one who played on. They are now keyed on the transaction count as well.

**After** (new read, new builder; a new career now opens with these lines too):

| | generated, coach lines | mod, coach lines |
|---|---|---|
| top-9 lines reading "Nobody to finish" | **0.3%** | **0%** |
| ...of those, a finisher was on the line | 0% | - |
| top-9 lines with no finisher | 1.6% | 1.0% |
| ...avoidable | **0%** | **0%** |
| poor chemistry L1 / L2 / L3 / L4 | 5 / 5 / 15 / 48% | 9 / 9 / 13 / 44% |
| checkers per 4th line | 1.64 (was 1.26) | 1.63 (was 1.59) |

Fourth lines: checkingLine 47% (generated) / 56% (mod), thinFinish 16% / 19%, noScorer 2% / 0%. They read "poor" by score, which is what a fourth line is, and say why. The remaining finisher-less top-nine lines belong to clubs whose twelve hold fewer than three finishers (7 of 192 generated, 1 of 32 mod).

**Calibration and fairness** (one regular season each, real Career, quick sim; before → after): goals per game 6.227 → 6.229 and 6.213 → 6.152 (generated), 6.774 → 6.768 (mod; target 6.13, the mod ran high before). League average top-nine chemistry (each column on its own read): AI 51.5 → 59.4, 52.6 → 60.3, 50.1 → 61.3. The GM's club left to its coach: 40.1 → 59.5, 59.3 → 64.3, 49.5 → 54.7 (the AI clubs' 59.4 / 60.3 / 61.3: same builder; the mod gap is that one roster). Tests: `src/engine/league/coachLines.test.ts`. Screenshot walk: `scripts/dev/lines-snap.mjs`.

**Open.** A GM in 'coach' mode who once edits a line owns the whole board from then on (pressing "Ask the coach to set lines" hands it back). The importer's and generator's `buildLines` still fill lines by overall; the coach replaces them at career start, so only farm and junior clubs keep them.

## What chemistry is worth (2026-12-30)

Each reason in a line's read acts on the skills it is about (`src/engine/league/unitChemistry.ts`): no finisher costs goals, nobody on the walls costs pucks, both D jumping costs chances against. Time together and friendships or feuds still lift or cut everything. The size on the whole is unchanged (0.95 to 1.05).

Goals over 82 games for 1 % on one unit's attack / on its defence, 28,000 simulated games a unit (eight clubs, plus and minus 10 %, same seeds):

| Unit | Attack | Defence |
|---|---|---|
| Line 1 | 1.45 | 0.52 |
| Line 2 | 0.96 | 0.41 |
| Line 3 | 0.59 | 0.41 |
| Line 4 | 0.35 | 0.44 |
| Pair 1 | 0.73 | 0.65 |
| Pair 2 | 0.52 | 0.60 |
| Pair 3 | 0.27 | 0.25 |

The board says Strong or Poor from three goals a season; between those it is neither, and not red. The assistant's bar shows up to three exact swaps worth a standings point or more (`assistantCalls.ts`), and is gone when he has none.
