# Career bug hunt — 2026-12-13

The owner asked for "bugs or weird illogical things that happen in the normal career windows". This log covers
the GM-facing career side: dashboard, inbox, squad, profiles, stats, trades, free agency, scouting, the offseason
desk. The match engine, 3D, title/new-career screens, the Office and the staff/meeting system belong to other
agents and were left alone.

## How it was hunted

- **Careers played** (all autopilot GM, muted):
  - modded 32-team league, seed 2031, Columbus, 2 seasons (`run.harness`, plus a save at the end);
  - modded league, seed 7, Utah, 2 seasons;
  - vanilla league, seed 4471, Iron Lake, 2 seasons (logic audit + screen probe);
  - vanilla, seed 99, Capitol City, 2 seasons (screen probe);
  - vanilla, seed 314, Silverpeak, 2 seasons (screen probe).
- **Logic audit** (`LA_RUN=1`): table, scoresheet and books add up.
- **New screen probe** (`src/engine/career/autopilot/screenProbe.harness.test.ts`, `SP_RUN=1`). It plays an
  autopilot career and, at every phase or offseason-stage change and every N steps, builds about 45 GM views
  (dashboard, squad, finances, standings, stats, inbox, trades, phone texts, offseason, FA hub, draft, combine,
  lottery, scouting, medical, postgame, match-day preview, season review, wrapped…). It cross-checks:
  - the cap figure across screens;
  - the record, dashboard against standings;
  - ages and contracts, squad list against profile;
  - one man, one roster; no retired man on a roster; lineups only from the roster;
  - free agents and waiver claims that are also on a roster;
  - identical mail; mail about players who don't exist;
  - text tells (undefined, NaN, unfilled slots, "1 games", "a A", reversed ranges, raw ratings).
- **Save inspection**: the end-of-run modded save was loaded to read the full trade log and the FA market over
  several days.
- **UI interaction audit** (`ui-snapshot.mjs --audit-only` on the built app). It ran with isolated
  `HOCKEY_USER_DATA`, off-screen and muted. Result: 23 destinations, 414 controls hit-tested, 0 dead controls,
  0 console errors.

## Fixed (each with a test that fails before and passes after)

Ordered by how often a GM meets it and how much it costs trust.

| # | What the GM saw | Where | Root cause | Fix |
|---|---|---|---|---|
| 1 | **AI clubs flip men they just acquired.** One defenceman changed clubs five times in four weeks, swapped back and forth between the same two clubs for the same winger. Modded save: Trevor Moore moved three times in three days, twice on one day. Farabee, Frank and Solovyov each moved twice in a day. Hayton went WPG→SEA→WPG. | League transactions, trade news, every club's roster | The league market's `busy` set held only men in pending talks. Nothing remembered a completed trade. | `aadd9461`: the trade date is stamped on the player (`lastTradedISO`, saved with him). The market leaves anyone traded in the last 30 days alone. Trade volume stays in band (82.5/season, deadline day 19). Test: `aiTradeProperties.test.ts` "NOBODY IS FLIPPED". |
| 2 | **Free Agents screen frozen all autumn.** From Sept 15 to Oct 3 the same men read "decides ~1d, Leaning COL", with five rival bids, and never decided. | Free Agents tab | Outside the July market `faDay` is 0, so the clock never moves. AI bids there only matter if the GM tables an offer, yet the view still built a "leaning" line. | `31f917e6`: no `lean` outside the July market. The screen labels the clubs "Would bid" and the clock says "on an offer". Test: `faHubOutOfWindow.test.ts`. |
| 3 | **A goal on zero shots.** "1 G on 0 S" on the stats table. Box-score shots came up short of the goals scored. A late tying goal gave the goalie a shot against that no skater had taken (league shots against exceeded shots by about 12 a season). | Stats, box score, goalie lines | The quick sim's late empty-net phase credited the goal without a shot or a `shot` event. | `fe87cf8f`: the scorer gets the shot, and the stream carries it (no rng draw, so nothing else moves). Test: `quick/emptyNetShot.test.ts`. |
| 4 | **"Reid Persson rested and ready", six times verbatim** in one season. | Inbox | Load-management return mail was one fixed sentence. | `ab6cb6bf`: a five-line pool on the no-repeat ledger that says how long he sat. Test: `restReturn.test.ts`. |
| 5 | **"The MWZ Line, reunited"** every time a winger came back from injury, always "Back together, and it looked like they had never been apart." | Inbox | Any re-activation of a named line fired the story, including injury splits that were deliberately silent. | `503c28dd`: only a split the papers reported earns a reunion, and it gives the games apart and the points on the first night back. Test: `hockeySoul.test.ts`. |
| 6 | **Same ceiling mail twice.** "New projection for Tristan Luneau: a third-pair defenceman" arrived twice, months apart, with nothing new. | Inbox (scouting) | The tracker fires on a potential-star change. The mail reports the role in words, which often had not changed. | `060e0270`: skipped when his last ceiling mail already named that role. Test: `ceilingMail.career.test.ts` (mocks three "rises", expects one mail; three before). |
| 7 | **Dead "View player profile" button.** "One name from the selection committee: Quinn Aalto" (a seeded historical Hall candidate) linked to a player who doesn't exist in the world. | Inbox | Mail kept a `playerId` that no longer resolves (seeded legends, purged retirees). | `5c0f496d`: `getInbox` drops the link when the player doesn't resolve. The stored mail is untouched. Test: `inboxDeadLink.test.ts`. |
| 8 | **"On pace for around 2–1 points this season."** | Player profile, scout report | The low end was floored at 2 and the high end was not. The model branch could also print "2–2". | `baa97bb4`: one range helper. The bottom end reads "a point or two"; a collapsed band reads "around N points". Test: `scoutReport.test.ts`. |
| 9 | **"The code, honoured"** read the same every time. The no-fight branch could say "0 penalty minutes and every one of them on purpose". | Inbox | One fixed sentence per branch, and no zero check. | `06776db0`: a nine-line pool (each headline carries a name). A heated rematch with no fight and no penalties sends nothing. Test: `hockeySoul.test.ts`; pool added to `inboxBeats.test.ts`. |
| 10 | "Wolves at the halfway mark: **a A**". "My grade is a F". | Beat writer midseason report | Template hard-coded "a {grade}". | `38589210`: `{aGrade}` slot from `aOrAn`. Test: `beatDesk.test.ts`. |
| 11 | Grades dek "**Loss 3-4** to Cedar Falls". Hockey writes the winner's total first. | Beat writer grades article and Feed | Dek used gf-ga. | `042e5e08`. Test: `beatDesk.test.ts`. |
| 12 | Postgame three stars "**1 shots**". | Postgame receipt | Missing plural. | `925f6699`. Test: `matchNight.test.ts`. |
| 13 | Result mail headed "**Day 54:** Win 4-2 vs PHI". This is low priority: the dashboard does show "Day 54/192". | Inbox | The sim day counter was used as the headline date. | `fcf08bca`: "Nov 23: Win 4-2 vs PHI". The flavour audit reads both forms. Test: `writingPass.career.test.ts`. |
| 14 | Harness noise: the autopilot reported "NHL roster size 28" as a major. The logic audit reported "roster over the hard limit". Both counted injured men, whom the game (correctly, like NHL IR) leaves outside the 26. | Autopilot and logic audit | The checks counted `rosterCount`, not healthy men. | `cd78540e`, `67d61eea`. |

## Checked and found sound

- **Cap figures agree** across dashboard, squad header and finances in all three probed careers (dead cap,
  retention and LTIR included).
- **Dashboard record matches the standings table.** League wins equal losses, PTS = 2W+OTL, GF = GA league-wide.
- **Squad ages and contracts match profiles.** Contract expiry minus years left is consistent in season. In the
  offseason the just-finished season no longer counts, by design.
- **Rosters**: no man on two rosters, no retired man on a roster, no free agent who is also rostered, no waiver
  entry on another roster.
- **No AI club over 26 healthy** in season, and no AI club below the cap floor.
- **No crashes** in any view, at any stage, in five careers.
- **Leftover free agents in the fall are fringe men** (60–66 overall at about $2M): realistic, not a market
  failure.
- **Table GF exceeds scorers' goals by about 40 a season.** That is shootout winners (+1 GF, no scorer), the NHL
  convention. The **+/- sum is negative**: empty-net and shorthanded goals, expected.
- **The four "covered control" findings** in the UI audit (Offseason buyout table) are rows below the fold of the
  table's own scroll box. It's an audit artefact; the controls are not dead.

## Left open

| What | Why left |
|---|---|
| **The delegated AGM rests the same man every couple of weeks** ("Your AGM ran the meeting: Reid Persson is being rested", repeated). The return mail is fixed (#4); the cadence is not. | **Handed to the staff agent** (staff meetings and staff actions are theirs). |
| **"Hayden Whitaker handled the board meeting" / "Preseason board meeting concluded"** repeat word for word every season. | **Handed to the staff agent** (`boardMeeting.ts`). |
| **Coach postgame quotes repeat verbatim within a season.** Examples: "No panic — Coach after 4-goal defeat", "The underlying numbers were excellent", about 5–8 per season. The pools rotate correctly, but a bucket is around 8 deep while a big win or loss comes a dozen times. | Content depth, not a logic bug. `coachQuotes.ts` sits under the staff/coach umbrella; it needs more variants per demeanor bucket. |
| **AI clubs keep departed and retired men in their line sheets** from awards to camp (about 40 slots league-wide per summer stage; the GM's club is clean). | Invisible to the GM: no screen walks another club's lines in summer, and `repairLines` runs before any game. Low value. |
| **Young stars as "(salary)" filler in AI trades.** STL got Michkov and Martone thrown in for Holloway; OTT bought Bouchard for two firsts, then used him as filler for Byfield. | By both clubs' own valuation in this database neither man is a cornerstone, so the judge allows it. Changing the valuation is a calibration call, not a bug fix. Worth an owner look. |
| **Skater over 32 TOI minutes** on opening night (logic audit, one game including OT). | Single-game sample, which happens with OT. Not a pattern. |

## Gates

- Fresh-cache tsc: web 177, node 157 (at the limits; no new errors).
- vitest `--no-file-parallelism`, every directory touched: `src/engine/career` and the full-sim calibration test (1305 passed), and `src/engine/quick`, `src/engine/story`, `src/engine/league`, `src/domain` and `src/renderer` (2124 passed). No failures. A whole-repo run was stopped after 19 minutes in `src/engine/agent/agentSim.test.ts`. It had one failure there ("scores only through the mouth", 40 s under load). That is the match-engine agent's area, and none of these changes touch it.
- Trade volume (world health, modded, seed 7): 82.5/season, in band 70–130; deadline day 19 (band 15–35).
