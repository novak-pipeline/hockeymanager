# Playtest — the Cup run (Detroit, 2026-12-14)

The owner's brief: manage a team until it wins the Stanley Cup, then say whether the game is fun.

**Setup.** Branch `improve-loop` @ 9a552e34. Mod league (`mods/nhl-ehm`, 32 teams), seed 1214, summer takeover (as the app starts a career). The GM decisions were made by hand, one beat at a time, through a new human-in-the-loop harness, `src/engine/career/autopilot/cupRun.harness.test.ts`. It loads the save, runs a decisions file I wrote for that beat, advances to the next stop and writes a digest plus a save the real app can load. Major beats were opened in the built app (Playwright, `HOCKEY_USER_DATA` scratch dir, `HOCKEY_OFFSCREEN=1`, `HOCKEY_MUTE=1`, `--mute-audio`). Line-up upkeep and the routine "reassure him" chats ran on a fixed policy, and I chose the answers to the important scenes.

The scratch folder holds the play diary, digests and screenshots. All screenshot paths below are relative to it:
`C:\Users\sawic\AppData\Local\Temp\claude\811508aae649c15b\af140154-0c99-4cfb-99e7-a6bd68133776\scratchpad\cup\`
(`diary.md`, `run\digest-*.md`, `shots\…`).

---

## 1. The run

| Season | Record | Pts | East | Result | Key moves |
|---|---|---|---|---|---|
| 2026-27 | 45-25-12 | 102 | 6th | R1 4-0 CBJ, **R2 lost G7** to WSH (G2 in triple OT) | O'Reilly, Rust, Burns bought for picks; Strome at the deadline |
| 2027-28 | 46-30-6 | 98 | 9th | **missed by 1 pt** | Lost every top FA; paid a 1st + 2 2nds + 3 kids for G Dostal (77) |
| 2028-29 | 42-27-13 | 97 | 10th | missed | Sandin Pellikka lost to an offer sheet; Byfield for two 1sts |
| 2029-30 | 39-33-10 | 88 | 9th | missed | Eklund (only FA star won, uncontested); matched SJS sheet on Edvinsson |
| 2030-31 | 49-21-12 | 110 | 4th | R1 4-1 OTT, **R2 lost G7** to MTL after leading 3-1 | Shane Wright for two 1sts |
| 2031-32 | 48-29-5 | 101 | 6th | **CUP** — 4-0 MTL, 4-2 OTT, 4-0 NYI, 4-0 COL (16-2), Dostal Conn Smythe | Lardis for top prospect; Seider + Wright re-signed via July 1 |

**Did I win the Cup?** Yes, in season 6 (2031-32).

**How hard was it?** The difficulty was in the wrong places. The deciding moves were trades that took three days each: rebuilding clubs sell 80+ players for picks. The deciding obstacles were systems I couldn't read:
- Free agency ignored my money.
- The June cap figure was wrong.
- An offer sheet resolved without a stop.

The playoffs then felt arbitrary. My best team (110 pts) blew a 3-1 lead in round 2. A 101-point team went 16-2 and swept three series. Skill mattered in getting into the playoffs. Inside them it felt like dice. Over six seasons I rarely felt out-thought by the AI, and often felt let down by the rules.

---

## 2. Is it fun?

**Verdict: in parts, really yes. It is already better than EHM at war-room theatre and at memory. Over a campaign, though, it is not yet fun enough. There is a real pull toward "one more season", but trust breaks too often to be worth 300 hours.**

**The best moments (these beat FM and EHM):**
- **Deadline Day.** The clock with half-hour stops, phone offers, the live wire, and a league-wide block with asking prices. It is the best screen in the game. (`shots\09\01-home.png`)
- **The captaincy feud.** I gave DeBrincat the C on day 1. The coach shut my door: "Larkin is taking it personally." I chose "split them up", and that was a real decision. Months later the game caught me putting two feuding players back on the same line: "You split them on Dec 25. They were back on the same line on Dec 26." That kind of memory is the game's signature.
- **Callbacks.** "In October 2028, the GM said playoff team. It was not." The season-review scene ("15th against a bar of 21st. You did what you said.") and the one-year trade re-grades also land.
- **The FA auction, when it explains itself.** "Montreal lead on Shane Wright… His number to sign with you is $11.3M." That is a two-way market you can read.
- **The Office.** Walking in after the Cup to "STANLEY CUP · 2031-32 CHAMPIONS — Put it up" was the only time the title felt like mine. (`shots\86\03-office-2.png`)
- **3D broadcast.** Owner models in real sweaters, period-highlight reels, intermission cards ("assistant coach: try this"), three stars and the scorebug all read as hockey on TV. (`shots\test-key\002.png`, `shots\w1-full\030.png`)

**The dullest stretches:**
- **Mid-season.** Between camp and the deadline, the decisions are "reassure him" for the 24th time. The extension chat appeared 24 times verbatim, and two other contract chats 9 and 6 times. The same newcomer "still living out of a hotel" scene ran 10 times, and two-option pressers ran 44 times. FM fills this act with match prep and squad rotation; here it is filler.
- **The playoffs as text.** A triple-OT loss, a blown 3-1 series lead and a Game 7 shutout were all written as regular-season results ("two-thirds of a good hockey game", "the least dramatic way to take two points"). Every series ends with the same handshake sentence ("held on to X a second longer than the cameras expected"), six times out of six.
- **Summers after year 1.** They became cap arithmetic I couldn't trust.

**The "one more season" pull:** real in seasons 1 and 5. In seasons 2-4 it came from stubbornness, not curiosity.

**How much did my decisions matter, and how visibly?**
- Trades mattered the most and were the most visible: three summer-1 trades turned predicted #15 into predicted #1.
- Board meetings: the choices are clear, with receipts later ("A promise kept / broken").
- Lines and tactics matter in the lever audit, but on screen "Poor chemistry" is a ±1% multiplier, so the screen oversells them.
- Free agency at the top end did not respond to my decisions at all.
- Playoff results gave no feedback I could act on.

---

## 3. Top 10 problems, ranked by damage to fun

1. **Free agency ignores money; "a chance to win" decides everything, and the GM can't see the gap.**
   - *Where:* Summers 2027 and 2028. I bid more than the leader on 7 top FAs and lost all 7. Makar: $14.6M vs PHI's $14.0M. Werenski: $16.4M vs BUF's $13.6M (+20%). Montreal (91 pts, missed the playoffs) won Makar "on a chance to win" over a 102-point Detroit.
   - *Why:* `rankOffers` (contracts.ts ~1036) weights contender strength up to 0.45 and caps the money term at ±0.2 weight. Strength is read on decision day, after my own UFAs had left, so a club with no goalie ranked as a non-contender.
   - *Knock-on:* The dominant club takes every FA (Buffalo won the 2028 and 2029 Cups).
   - *Fix:* Read contender rank from last season plus the projected roster. Let money above the best rival bid outweigh it at some margin. Always show "his number with you is $X" — today it appears only sometimes.
2. **The June cap figure counts the contracts you are trying to re-sign.**
   - *Where:* Summer 2027: the desk said $8.97M of space; on July 1 it was $40.27M. I sold Bryan Rust for a 2nd to make room I already had. Summer 2031: re-sign offers to Seider and Wright were refused ("does not fit under your cap"), so both had to reach UFA before I could sign them.
   - *Fix:* From the end of the playoffs, compute cap space and the re-sign cap check against next season's committed payroll, as the NHL does.
3. **The offer-sheet match is not a hard stop.**
   - *Where:* NJD's $15.8M × 7 sheet for Axel Sandin Pellikka (85 D, age 23) resolved itself after two Continues: "an unanswered sheet decides itself". That is B2.2: a decision this big must block Continue.
   - *Fix:* Make it a beat gate with Match / Let him go. The AGM may only delegate it if the GM opts in.
4. **The playoffs are not louder than the regular season (B3.3).**
   - *Where:* No "Game 7 tonight" beat and no series-lead or collapse story. The Montreal rematch after last year's Game 7 got no framing. Playoff overtime was written as "Three-on-three, and it did not last long" (playoff OT is 5-on-5) and "take two points" in a playoff game. The match viewer's drop-the-puck card says only "DET @ CBJ", with no round or game number (`shots\10\03-watch-later.png`). Even **Stanley Cup Final Game 1** opens on a bare "DET @ COL" (`shots\85-cup-final-g1-pregame.png`). Between rounds the dashboard's "Last result" card still shows a regular-season game from three weeks earlier (`shots\85-playoffs-last-result-wrong.png`). The Cup mail says "They won it the way the preseason favourite is supposed to" (we were picked 10th). The dashboard marks your own title with the same yellow banner as other clubs' titles, while the header still says "Board: Moderate" (`shots\86\01-home-champions.png`).
   - *Fix:* A playoff template set keyed on series state (lead, elimination, Game 7, OT number, rematch) and a bespoke Cup beat. Ban regular-season phrases in playoff phase.
5. **Repetition at the scene level (B4.5).**
   - *Where:* Counts are in §2. The board meeting is word-for-word identical each September for six years ("Thanks for coming in… Detroit Red Wings's numbers…", "Last item, a pleasant one"). The same handshake line ended six series.
   - *Fix:* Variant pools with a no-repeat ledger for interactions and board scenes. Fold the per-player "can we talk about an extension?" into one AGM summary card.
6. **Board yardsticks contradict their own words.**
   - *Where:*
     - Season 1: the mandate read "a deep playoff run", but the verdict was taken from the regular-season rank (8th vs 5th → "GM on notice") after a Game 7 in round 2.
     - Season 2: "A 12th-place finish against a target of 14th… falls short" (it was missed playoffs vs a rank target). A week later the owner opened with "you returned 12th, that's real signal".
     - Preseason year 1: "Projection said 10th; you returned 3rd" — that was the alphabetical 0-0-0 table.
   - *Fix:* Judge on the axis the mandate names. Never quote the standings before game 1.
7. **The summer-takeover draft picks are phantom assets (exploit).**
   - *Where:* At takeover the 2026 picks — for a draft that had already happened — are listed with full value. I traded them for O'Reilly (87), Rust (82) and Burns. They vanished at rollover. A year later the game re-graded "2026 R1 for O'Reilly: the ledger reads clearly in your favour". Together with "Florida, Vegas, Edmonton, Toronto all *rebuild*" on day one, this hands the user a contender in week one.
   - *Fix:* Drop the current-year picks at `startAtOffseason`, and re-derive postures after the import.
8. **Negotiation and trade-state bugs.**
   - *Counter equals offer:* Dostal and DeBrincat "countered" with exactly my offer (summer 2031).
   - *Lost counter-offer:* A counter-offer from Buffalo disappeared after save/load. The gate was null and the incoming list empty, against B7.4.
   - *Asking prices:* "Asking a depth forward" on the block was refused when I offered a depth forward.
   - *Bid counts:* The FA hub showed "bids: 5" for a player who then signed with "nobody else had made him an offer", after I had overpaid by $2.6M.
   - *Fix:* Treat a counter at or below the offer as acceptance. Serialize counters. Generate block asking prices from the same valuation that answers.
9. **Lines drift silently.**
   - *Where:* After injuries in fill-gaps mode, Larkin (83) ended up on the 4th line, Chiarot (63) on the top pair and Faulk was scratched. Nothing told me; I found it at day 30.
   - *Where:* The coach's "split them up" is undone with no warning when the GM re-applies his saved lines.
   - *Fix:* Restore returning players to their slot. Show an "active orders" badge (split pair, promised top-six role) on the line board.
10. **Text and date slips that break immersion.**
    - "DET cashed in Bryan Rust… the price going the other way: Bryan Rust".
    - Burns called "the captain".
    - Draft board: "#14 against #269, *because* there are maturity and attitude questions" (attitude questions given as the reason to rank higher).
    - Inbox items dated **15 Sep 2028** while the date was Oct 2027 (`shots\24-home-future-dated-news.png`).
    - "NHL (EHM import, dev) - 2026-27 2025–26 season begins".
    - A groin strain "on a stretch save" for a winger.
    - "O'Reilly adds shot volume from the point" (he's a centre).
    - 43 stale international items dumped on July 1.
    - Four advisers giving identical draft advice every round.
    - In 3D, the fast-forward card read "OT 13:22" during the 3rd period at 2-0 (`shots\test-key\020.png`).

**Also worth a ticket:**
- **3D:** The broadcast camera sometimes frames empty centre ice while the puck is behind the net (`shots\w1-full\053.png`, `014.png`). During a hit replay a stick runs through a downed player (`shots\w1-full\060.png`). Name tags overlap the scorebug. The glass along the near boards renders as a visible screen-door dither (`shots\w2-ext\006.png`, `012.png`). One cut sits behind the near-side crowd looking down through the glass (`006.png`). Detroit's red/white and Colorado's maroon/white read as the same team at broadcast distance.
- **Topbar "Watch":** on a non-game day it silently sims a day instead of going to the game. "To game" plays the game rather than stopping before it.
- **Title-screen load:** Load career stays disabled about 5 seconds per save (29 s with 6 saves).
- **July 1:** an elimination presser modal appears two months after the season ended.

---

## 4. Five things that work and must be protected

1. **Deadline Day** (clock, phone, wire, block). This is the genre's best deadline. Keep it and make the rest of the year feel like it.
2. **The memory and receipt machinery.** Feud follow-ups, presser callbacks ("he said playoff team. It was not"), promise ledgers at board meetings, one-year trade re-grades, and "A promise that never came" for Gibson. This is the differentiator from FM and EHM.
3. **Trade evaluation legibility.** Partner verdict, net value, "they need a player back", NTC and crease-shortage reasons, and AGM lines. I always knew why a deal was blocked.
4. **The negotiation surfaces.** The price-by-term table, agent counters, RFA qualifying offers, arbitration, and the FA hub's standing note when it names a number.
5. **The 3D broadcast package and the Office.** Real sweaters on owner models, period reels, intermission cards with coach notes, three stars, and the Office as a trophy room.

---

## 5. Balance notes

- **Smart play or luck?** Getting into the playoffs was mostly smart play and trade volume. The Cup itself was luck. The 110-point team lost round 2; the 101-point team went 16-2. No playoff lever gave a visible receipt.
- **Exploits found:**
  - *Takeover picks.* Phantom current-year picks at the summer takeover.
  - *Rebuild posture.* Champions flagged as rebuilding at the import, so they sell 80+ veterans for a single 1st or two 2nds.
  - *Cap absorption.* Cap-tight clubs give away 79-rated players on bad deals for a 3rd (Dorofeyev, $11M × 6). It is only useful because free agency is closed to the user.
  - *Development.* Sandin Pellikka went 70 → 85 in two seasons and Dostal 77 → 80. Fast enough to plan around, so it is not an exploit.
- **Not exploitable — too strict:**
  - Salary dumps never cleared, even with a 3rd and a 4th attached.
  - Every starting goalie was blocked ("would leave them short in the crease"), so losing the goalie in free agency forced a catastrophic overpay.
- **The dynasty risk:** "chance to win" in free agency compounds. Buffalo signed every top FA for two summers and won two Cups. The user is shut out until he is already a contender.

---

## Notes on method

- **3D games watched:**
  1. 2027 R1 G1, DET 4-1 CBJ, in Key Moments mode (`shots\test-key\`).
  2. 2027-28 regular season, COL 5-4 DET in OT, the complete game in Full mode at the viewer's 2× speed button (`shots\w1-full\`, 60 frames).
  3. 2032 Cup Final G1, DET 1-8 COL, in Extended mode (`shots\w2-ext\`, 40 frames). The postgame calls it only "PLAYOFF FINAL".

  These were watched on copies of the career at those beats. The harness career ran the same games itself, and Final G1 came out differently there (a 4-2 win), so the watched games are not part of the canonical results above.
- **Harness gaps (mine, not the game's):** the routine interactions were answered by a fixed rule, and the season-review gate wasn't stopped on until season 3. The Sandin Pellikka offer-sheet loss happened because the harness advanced two days. That is exactly what two Continue presses do in the app, which is why it ranks #3.
