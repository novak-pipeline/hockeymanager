# Steam store page: Dynasty Hockey Manager

Draft 2, 2026-12-27, for Max to judge and then paste into Steamworks. Claude drafts; Max owns the account and does every
step there. Every feature line below was checked against the code on 2026-12-27 (the table near the end says where).
Check them again on the build that ships. Pictures and trailer: `build/steam-store/` (local, never in git), made by
`scripts/release/store/`.

## Name

**Dynasty Hockey Manager**

Never use "Franchise Hockey Manager" (OOTP's series) or "The Show" (Sony) in the title, the art, the tags or the text.

## Short description

Steam's page only says "a few hundred characters", plain text, no dates or calls to buy. We keep it under 300.

> You're the GM. Draft teenagers, haggle with agents, work the phones on deadline day and set your lines, then watch the
> game in 3D. Your league remembers every season, trade and Cup. Take over one of 32 clubs and see how many years they
> let you keep it.

## About this game

Headings in bold, one short block each. Where a line says *(picture)*, a textless crop or a short loop can go in later
(each file under 5 MB, 15 MB in all).

> **You run the club**
>
> Pick one of 32 clubs in a fictional league and take the GM's chair. You sign the contracts, make the trades, run the
> draft and set the lines. The owner sets the mandate, and he can fire you.
>
> **Deadline day has a clock**
>
> It opens at 8 a.m. and shuts at 3 p.m. Rival GMs call about your players, deals break around the league, and your staff
> argue about whether to buy or sell. You can also leave it all to your assistant and live with what he does.
>
> **Seven rounds, and your scouts will be wrong**
>
> Send scouts to junior, college and European leagues. Each one has his own eye, so their reports disagree, and some of
> them miss badly. Build a draft plan, work the war room, then wait three years to find out who was right.
>
> **A salary cap that bites**
>
> Entry-level deals, restricted and unrestricted free agents, offer sheets, arbitration, waivers, no-trade clauses and
> injured reserve. Agents push back, and a player whose promise you broke remembers it.
>
> **A phone that rings**
>
> Your captain, your coach, an agent, the owner, a man you traded away last year. They call about things that happened,
> and what you tell them comes back later in the season.
>
> **Game night in 3D**
>
> Watch any of your games like a broadcast, with the light show, the replays, the fights and the handshake line. Take the
> full game, an extended cut or the key moments. There is a 2D rink too, or sim it and read the story in the morning.
>
> **Win it, and it stays won**
>
> Your captain lifts the Cup, the banner goes up at the next home opener, and the record book, the Hall of Fame and your
> own office fill up with what you did. Open packs of player cards with the league's own seasons printed on the back.
>
> **Your league, your rules**
>
> Start with a fantasy draft. Change the points system, the length of the season, the playoff series or the cap. Play two
> divisions with promotion and relegation. Turn on Ironman and live with one save. Design sweaters and edit the rosters.

No real league, club or player is named anywhere on the page. The page also doesn't say "NHL-style": "pro hockey" is
enough, and it names nobody's mark.

## Tags (pick in Steam's tag tool; the first ones weigh most)

Management, Hockey, Sports, Simulation, Strategy, Singleplayer, 3D, Choices Matter, Realistic, Replay Value, Moddable,
Sandbox, Economy, Indie.

Seen on Steam 2026-12-27: the best-known football management game carries Management first, then its sport, then
Simulation and Sports. A search for "hockey manager" is a wall of blue, white and red ice; ours is black and gold on
purpose.

## Genre and settings

- Genre: Sports, Simulation, Strategy, Indie.
- Features: Single-player. **Steam Cloud** only after the Auto-Cloud root is set (docs/STEAM-DECK.md §5). **Steam
  Achievements** not yet: the game keeps 38 of its own, but nothing hands them to Steam until the SDK is approved.
  **Steam Workshop** not yet, for the same reason: mods load from a local folder. **Controller**: partial, tested with a
  scripted pad, not on a real Deck.
- Languages: tick **English** (interface). The menus and tables also exist in German, French, Swedish, Finnish, Czech and
  Russian, but only about a tenth of the story text does, so ticking those would promise too much. No audio languages:
  nobody speaks in the shipped game.
- Release date display: **"Coming soon"** (Max, 2026-12-19). The page must be public at least two weeks before release.
- Price: $19.99 (locked 2026-12-04), 10% launch week.

## Content survey (draft for Max to confirm; read the survey's own wording first)

Valve's page, read 2026-12-27: the AI section is about content that ships and that players see or hear (art, sound,
story, translation). It asks for a detailed description. Tools that only made the work faster are not its focus. Anything
shipped that isn't true here is Max's name on it, so each line has a check.

**Generative AI, pre-generated. MAX TO CONFIRM every line:**

> Some content in the game was made with AI tools during development and then picked, checked and edited by the developer:
> the still pictures behind some menus and meeting screens, the crests of the 32 fictional clubs, the cloth, leather and
> tape textures in the 3D match, and the title music. Much of the written text (news, reports, dialogue and their
> translations) was drafted with AI tools and edited. AI coding tools helped write the program. No AI was used to imitate
> a real person, club or league.

| Line | What it rests on | Max confirms |
|---|---|---|
| Menu and meeting pictures | `assets/scenes`, the set of 2026-12-14 (Seedream, with Nano Banana for wording). The `fe-*` ones are the game's own 3D arena, not AI | [ ] |
| Club crests | Qwen-Image 2512, run locally (`src/render2d/clubArt/crests/README.md`) | [ ] |
| Cloth, leather and tape | `assets/kit-detail.webp`, from text prompts (Qwen-Image) (docs/3D-ANIM-HANDOFF.md). If our own skater ever replaces the bought one, add "and a pair of skates" (Tripo, docs/SKATER-REWORK.md) | [ ] |
| Title music | "Octane Riff", made with Suno: **confirm the plan allowed commercial use**. The eleven menu tracks (ACE-Step) are not in the build folder today; add "menu music" if they go in | [ ] |
| Written text and translations | templates drafted with AI, checked by the prose audit, edited | [ ] |
| "edited by the developer" | true only if Max has looked through them; if not, say "reviewed" for what was reviewed | [ ] |

Sounds are recordings under CC0 plus our own processing, not AI (docs/SOUNDS.md). Player portraits are not in the shipped
build; if the face pack goes in, add "player portraits".

**Generative AI, live: none.** The shipped build has no key field and no AI writer; a test holds that
(`src/main/releaseBuild.test.ts`). Everything it writes while you play comes from templates and the simulation.

**Mature content.** Hockey fights with bare fists, players hurt by hits, no blood shown. No gambling, no drugs, no sexual
content. Card packs are earned in the career and never sold; if the survey asks about random items, say exactly that.

## System requirements (measure before submitting; do not guess)

- OS: Windows 10/11, 64-bit. No Mac or Linux build at launch.
- CPU, RAM, GPU, disk: still to be measured on a modest machine.

## Graphical assets

Sizes read on Valve's public pages 2026-12-27 (`/doc/store/assets`, `/standard`, `/libraryassets`, `/rules`, `/trailer`).

| Asset | Size | Needed | Rules that matter | Draft |
|---|---|---|---|---|
| Header capsule | 920×430 | yes | art, name, nothing else: no quotes, scores, awards or "wishlist now" | done |
| Small capsule | 462×174 | yes | shown down to 120×45: the name should nearly fill it | first version, the Cup's rim is cut off |
| Main capsule | 1232×706 | yes | as the header | done |
| Vertical capsule | 748×896 | yes | as the header | done |
| Page background | 1438×810 | no | quiet; Steam tints it | done |
| Screenshots | 1920×1080 or more, 16:9, at least 5 | yes | only the game itself: no concept art, no added words. Mark at least 4 "suitable for all ages" | 6 picked, 6 in reserve; some to be taken again |
| Trailer | up to 1920×1080, 30 or 60 fps, H.264, 5,000 kbps or more, AAC | yes | the first one should be mostly gameplay | not cut yet |
| Trailer thumbnail | 1920×1080 frame of the video | no | no words | not made yet |
| Library capsule | 600×900 | yes, before release | name, no other words | done |
| Library header | 920×430 | yes, before release | as the header | done |
| Library hero | 3840×1240 PNG | yes, before release | **no words at all**; keep what matters in the middle 860×380 | done |
| Library logo | 1280 wide and/or 720 tall, PNG | yes, before release | the name only, clear background | done |
| Shortcut icon | 256×256 ICO or PNG | yes | | done |
| App icon | 184×184 JPG | yes | | done |

All art is composed from the game's own pictures and type, by script (`scripts/release/store/`), on this PC. No image generator touched it, and the
bought player model never left the machine. The capsules show a sweater and crest from the shipped fictional league.

## Trailer

Not cut yet. It goes in `build/steam-store/trailer/` and will have no sound. **A cleared music track is still needed.** Valve wants AAC audio, so the
final file is made again once there is one.

## Where each feature line was checked (2026-12-27)

| Line | Where |
|---|---|
| 32 clubs | `src/data/clubs.ts` |
| Fired by the owner | `docs/PRESSURE-AND-FIRINGS.md`, `JobMarketScreen.tsx` |
| Deadline clock 8 to 3, or left to the assistant | `src/engine/career/deadlineClock.ts`, `DeadlineDayScreen.tsx` |
| Seven rounds (can be changed) | `src/engine/league/draftFormat.ts`. The old draft of this page said two |
| Junior, college and European leagues | `src/data/feederClubs.ts`, `fictionalWorld.ts` |
| Scouts disagree and miss | `docs/SCOUTING-ACCURACY.md` |
| Offer sheets, arbitration, waivers, clauses, injured reserve | `career.ts` (`matchOfferSheet`, `arbitrationCases`, `placeOnLtir`), `WaiverWireScreen.tsx` |
| The phone and its memory | `docs/PHONE.md` |
| 3D by default, 2D rink, three lengths | `MatchViewer.tsx` |
| Light show, handshake, Cup night, banner | `src/render3d/pregame`, `src/render3d/cup`, `docs/PLAYOFFS.md` |
| Record book, Hall, office, cards | `HistoryScreen.tsx`, `docs/THE-OFFICE.md`, `docs/CARD-PACKS.md` |
| Fantasy draft, rules, promotion, Ironman | `docs/LEAGUE-MODES.md`, `contract.ironmanNote` |
| Sweater and roster editors | `UniformEditorScreen.tsx`, `RosterEditorScreen.tsx` |

**One thing doesn't fit yet:** docs/RELEASE-PLAN.md §2d still says the 2D match is the shipped view and that the store
doesn't depend on 3D. The build now opens in 3D, and this draft leads with it. If 3D were held back, the first pictures,
the capsule and half the trailer would have to go.

## Max's steps in Steamworks

1. Create the app with the name above (the $100 fee gives one app credit).
2. Store Page Admin: paste the text, set tags, genre, languages, release-date display.
3. Upload the graphical assets and the trailer.
4. Fill the content survey, including the AI section.
5. Mark the page ready for review. Valve takes 3 to 5 business days; submit at least 7 business days before the
   page should go live. Then Max presses the button to publish it as Coming Soon.
