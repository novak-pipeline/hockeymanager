# Max's ideas, 27 December 2026 (evening of a Cup win in the 2030 season)

Max: "new ideas to add to the list and work on overnight". The words below are Max's; the job names are ours. Tick a line only when it
is in the team base and measured. A thing Max reported as wrong goes before a new thing.

## Reported wrong (first)
- [x] (in the base) L1 "i got a message about who won the draft lottery before i even started the draft lottery event."
- [x] (in the base) L2 "also the team that won had traded away their pick to me so it should be me (from that team)."
- [x] (in the base) L3 "the board extended my contract without even talking to me or giving the player the option to decline or negotiate their contract"
  (the mail: "The board has extended your contract: 3 more years at $2.3 million a season. Your clauses carry over.")
- [x] C1 (in the base) "Card value shouldn't go down if a player declines over time" (Crosby 2028-29 Silver Holo: 69, was 230 the day it was printed).
  "especially if they had a great career, it should be based on their career (how much they won, points)"
- [x] (in the base) S1 "stick glitch sometimes detaches / floats during faceoffs"
- [x] (in the base) H1 "Hall of fame, history, actual historical stats from this database, information, and the bio writing all needs work"

## Money and people
- [x] (in the base) L4 "if a team wins a cup players will expect a bit more money (within reason) next contract. winning should raise players market value a bit"
- [x] (in the base) L5 "player that plans on retiring reach out to you first, with option to give them a job but its not guaranteed they will want one in retirement"
- [x] (in the base) T1 "phone call / texting revamp": docs/PHONE.md; one season measured on the save copy and on the fictional league

## Playoffs and the Cup
- [x] (in the base) P1 "playoff polish / special things, ceremony, handshakes after a series (even if only viewing key moments)"
- [x] (in the base) P2 "actual cinematic that plays if you win the cup, showing playoff mvp as well, celebrations"
- [x] (in the base) P3 "home opener of next season you'll raise your new banner"

## Cards
- [x] (in the base) C2 "more polish / features for the card binder, curated sets players can collect towards completing, receiving rare bonus packs if they complete it."
- [x] (in the base) C3 "More polish so the card packs look better, the card designs themselves already look really cool." Keep the designs.
- [x] (in the base) C4 "any other cool ideas for card binder as well let me know". Max on the cards: "the card idea is spectacular, i won the cup this year in my
  save in 2030 and pulled the 1 of 1 card and it felt awesome, i think people will love it."

## Office, sound, look
- [x] (in the base) O1 "better polish / experience for the office"
- [ ] O2 "sounds effects", "SFX need work"
- [x] (in the base) O3 "old timey footage mode / filter / alternate appearance and gear / presentation for people that will play classic databases"

## Ways to play
- [x] (in the base) M1 "custom jersey mods"
- [x] (in the base) M2 "a mode where you fantasy draft players from your data base"
- [x] (in the base, off unless chosen) M3 "a mode where it changes league rules so there's relegation and promotion to higher or lower leages like football manager (maybe even option
  to buy / sell players but that might be too much)". Buying and selling: only an idea so far, a design note, not built.
- [x] (in the base) M4 "option to change league rules" (part of it exists: the league rules editor; say what is missing)
- [ ] M5 "any other things players may want to do": suggestions for Max to pick from, not built.

## State at 06:25, 27 December
- Full test set of the first batch (9e02511a): green but for three tests that were wrong or out of time, all put right (World Juniors: a real old fault, fixed).
- RUNNING: the full set on **d5e28916** (everything ticked above, hats, cameras, near fans, carrier's stance, trades, units by position). Green and Max's game closed:
  fresh backup of the saves, `merge --ff-only d5e28916` in the main checkout, build, smokeMain, gpu-fallback.json absent. Then tell Max what is in.
- Agents: a99bf146 H1 history (finishing) · a33444c2 M2 M4 M3 modes · af0dc51c T1 phone · a9d19120 second round on the Cup and the banner · a0707e84 S1 sticks at the draw ·
  a17ed569 lurches · adfe3476 stick-foul cost (98b32b1a, waits for its last tests; check that its test's line for slashes is fair) · a40b5bad offsides and slot (last 60 games).
- NEXT: O1 office · M1 jerseys with O3 classic look · O2 sounds. The 5-hour usage was at 79 % at 06:22 (new window 07:20): start nothing new before that.
- Asked Max (their save): the doubled first-round pick, keep or remove; reopen the GM's contract talk or leave it. Also: is 782 right for a legend's Silver Holo; the pace of sets.
- T1 phone in the base (30309af4). M1 + O3 started 07:35 (ac9a6329). M3 gaps: a33444c2. Skating round 13: a17ed569. Fouls merged (950b0c9c).
- **08:02: d5e28916 is in Max's normal game** (backup K:/hockey-saves-backup/2026-12-27-before-morning-update; smoke run no errors). The banner-night guard (2095d1f7) follows it into the game; its crash's cause is still unknown, ten runs going.
- The second full set runs on 63e93fc6 (adds phone, history, modes, attack, fouls, lurches, the stick at the draw).
- H1 in the base (252a5bf9). O1 office started 07:20 (a6220fec). The suite on d5e28916 fails three beatGateAudit tests: the test's walker did not know the board's offer; fixed in 34a1f9a8 (9 passed), so they do not hold d5e28916 back.
- Asked Max: add the 2025-26 season to the mod database (about 1,300 public NHL pages; back up database.json; patch the save on a copy first).
- Small: the lottery's order list cuts off "from ..." in rows 2 to 9; the yearly recap names no lottery winner when the pick was traded; playoff nights spread (about four series a night).

## Card ideas for Max to pick from (C4, not built)
A framed card on the Office wall · a rookie card packed away and opened again in ten years · players react to their own card, sign one if they like you ·
a team photo card after a Cup with the whole roster on the back · "moment" cards from watched games with a still of the goal · a yearly guide with the ten
biggest risers · another card look for each decade · a rival GM who collects and writes about his finds.
For Max to judge: the pace of sets (`CHASE_ODDS`, `SETS_PER_SUMMER`), and whether 782 is right for a legend's Silver Holo.
- **Found 27 Dec, for the list:** a game tires every man about the same, ice time does not count (a top-pair man is no more tired than a fourth liner). Needs its own measured job with recalibration. Third batch so far: sticks on passes (406b96a2), rest a man for real (262cc674).
- **27 Dec 12:50:** second batch (6f9995d0) is in Max's normal game: full set green after two fixes, smoke check clean. Third batch in test (fcb76411): sounds (O2, waits for Max's ears), fast office, tiredness limits and real rest, sticks on passes.

## Max's answers, 27 December afternoon

- Sounds: yes to the new crowd, to free recordings and to files that need a credit (in the normal game since 14:20). Freesound sign-in and download are Max's step.
- 2025-26 season into the mod database: YES. Back up database.json first; NHL API numbers only; new careers.
- Doubled pick in the save: remove. DONE in 3d61a9b3 (heals on loading), goes in when the game is closed.
- GM contract: stays as it is in the save; the talks are fixed for the next time.
- Next game mode: expansion club. YES.
- Promotion/relegation draft order: "not sure, should be how soccer is". Taken as: no lottery and no reward for losing by luck, order by where a club finished; staying up is the prize. Youth academies instead of a draft is the full soccer way: asked.
- Steam store page: YES (running).
- Handshakes do not clasp, hands in celebrations twisted or backwards: running (Cup agent, round three).
- 3D faces / face generation: Max asks when. NEXT free agent slot, before the expansion mode: pilot of eight men whose 3D face is the face on the portrait; then the pool.

## Max while playing, 27 December ~15:00

- "afilliate clubs (one below our ahl team)": running (agent a33444, docs/handoff/ECHL-AFFILIATES.md).
- "right now for in the system it suggests only one college for every prosepect": DONE. It was the same school for everybody: one school a league, and the strongest always won. Each kid now hears from two to four schools of his own; a summer already saved is widened on loading, the GM's pick stays.
- "That takes your outstanding performance bonuses past the $9.3M cushion, i cant give entry level deals because of t his": DONE. Bonuses never block a signing now, the offer warns; the bill (what big-club kids earn past the ceiling) already lands on next season.
- "and we need work on retired players transitioning to staff": running (agent a6786d, docs/handoff/RETIREES-TO-STAFF.md).
- The doubled pick: the save's draft was run (autosave 14:57) before the heal could go in, so the extra picks were used. Nothing to heal any more.
- 2025-26 season for the mod: numbers fetched (K:/nhl-data/landings-2026-12), scripts/dev/mod-refresh/history2025.py writes it; INSTALLED 27 Dec ~17:15 (a full season simulated from it; the old file is mods/nhl-ehm/database.pre-2025-26-stats.bak.json). New careers only.
- "crosby retired but i didnt see the penguins retire his number": the club waited for the rollover to say it. It now comes with the retirement (and on loading a summer save), his last season in the numbers; banner at the home opener as before.
- 27 Dec, later: "lets delay the soccer league style features for now": no more work on promotion/relegation (draft order without a lottery, no-draft academies, buying and selling players). What is already in stays as an optional rule. Do not start it again until Max asks.
- "the goalies pants (beneath pads) look like they need to be fixed they look too skinny": done, 49d726c5.
- Steam page: may lead with the 3D game, YES ("yes the 3d is good enough to show now, but we need variations with the faces on the models / the face generator for new gens / fictional players sorted"). Faces are the top job; the final Steam pictures and trailer wait for them.

## Max, 27 December ~17:00

- "i dont like how calls from players just take you to the inbox and make you pick one of 4 responses" (keeps: "i like the new page for it / texting"): running, phone round two (agent af0dc5, docs/PHONE.md).
- "and remove the messages from mom": DONE ccb4a139, older saves lose the thread.
- "allow players to select different jersey designs as well in the jersey editor, like different paterns": DONE 2ebe6cec (28 patterns, 16 designs, picked from pictures).
- "did you sort out the proper history and bio writing / hall of fame stuff": bios, plaques and record book are in the game since the morning. Read on Max's save: true and readable; "has won ... in 2030" fixed. Left: great players from before the save have club records only.
- Second affiliate: c7a23046 merged, Farm tab looked at in summer and in season on the save. Found there: farm coaches never changed a drawn lineup, so a better man sent down never played; now weekly (freshenFarmLines). Slot shooting: c29d3c36, not to merge before its gate. Switched off the same evening, see the end.

## Max's answers, 27 December evening

- **Second affiliate: OFF** (`Career.secondAffiliates`). Clubs shouldn't share one, and Max doubts one is needed at all. What matters: prospects go to college if they choose, and maybe the GM gets a little more say. Today: each summer his drafted kids weigh several schools and clubs, the GM tells each which he prefers (In the System), the kid decides. More say = open idea, not decided.
- Kept from that work: farm coaches dress their best men weekly, farm leagues play over the whole season.
- **Steam page: not "The Lift".** Polished hero images made with an AI model, with real gameplay pictures alongside. Rules: text-only prompts or our own original art, never the bought model or its renders, no real players, names or logos; tick Steam's AI disclosure.
- **Google GNM test approved** (54 MB head model, 33 MB face reader, in K:/facegen-lab/gnm). After the pilot of eight.
- **Club legend as adviser: YES**, with real work (a young player, a free agent's decision, an unhappy veteran). Running.
- **Phone call to a prospect about where he plays: YES.** With the phone job.
- **Mini PC** (`ssh minipc`, K:\Claude Code\mini-pc\README.md): Node and Git approved; tests and simulations to move there once one run compares well. Never saves, the bought model or real-player data on it.
- **Spoken AI phone calls: SKIPPED** for the release (asked about Scam With Your Friends: Whisper on the PC, DeepSeek/OpenRouter online). Maybe after release; don't raise it before.
- **The phone, Max's direction (27 Dec):** trades stay the way they are (no trading on the line); the phone must not make the game more complex; warm messages from players stay ("I like how players will send you messages about how they're happy for the time here"); a call never opens the inbox; no family members on it. My wider plan (tips to distrust, overlapping calls) was turned down: don't bring it back.
