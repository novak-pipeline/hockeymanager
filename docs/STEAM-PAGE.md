# Steam store page: Dynasty Hockey Manager

Draft 3, 2026-12-27, for Max to judge and then paste into Steamworks. Claude drafts; Max owns the account and does every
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

**Generative AI, pre-generated. MAX TO CONFIRM every line.** Text for the survey, for the build as it is today:

> Some of the game's art was made with AI image tools during development, then picked and checked by the developer: the
> still pictures behind some menus and meeting screens, the crests of the 32 fictional clubs, and the cloth, leather and
> tape textures in the 3D match. The title music was made with an AI music tool. Much of the written text (news, reports,
> dialogue and their translations) was drafted with AI tools and edited. AI coding tools helped write the program. The
> main picture on this store page and in the Steam library was also made with an AI image tool. The screenshots and the
> trailer show the real game. All of this was made before release: the game does not generate any AI content while you
> play. No AI was used to imitate a real person, club or league.

If the player portraits go into the build, the first sentence gets one more item, after the crests: "the portraits of the
fictional players and staff". Don't tick it before they are in: Valve asks about what ships.

| Line | What it rests on | Max confirms |
|---|---|---|
| Menu and meeting pictures | `assets/scenes`, the set of 2026-12-14 (Seedream, with Nano Banana for wording). The `fe-*` ones are the game's own 3D arena, not AI | [ ] |
| Club crests | Qwen-Image 2512, run locally (`src/render2d/clubArt/crests/README.md`) | [ ] |
| Cloth, leather and tape | `assets/kit-detail.webp`, from text prompts (Qwen-Image) (docs/3D-ANIM-HANDOFF.md). If our own skater ever replaces the bought one, add "and a pair of skates" (Tripo, docs/SKATER-REWORK.md) | [ ] |
| Title music | "Octane Riff", made with Suno. Max confirmed on 2026-12-27 it is fine to use. The eleven menu tracks (ACE-Step) are not in the build folder today; add "menu music" if they go in | [ ] |
| Store and library picture | Qwen-Image 2512 (Apache 2.0) on Max's own PC, from a written prompt only: no input picture, no real name, club or brand (`scripts/release/store/cover-prompts.py`). The room above, below and beside it is painted on by Qwen-Image-Edit 2511, also on that PC, with our own picture as the only input (`cover-extend.py`). The name is drawn letter by letter by us, no font (`logo.py`) | [ ] |
| Player portraits | **Not in the build today** (docs/FACES-AND-CRESTS.md). Same local model if they go in | [ ] |
| Written text and translations | templates drafted with AI, checked by the prose audit, edited | [ ] |
| "edited by the developer" | true only if Max has looked through them; if not, say "reviewed" for what was reviewed | [ ] |

Sounds are recordings under CC0 plus our own processing, not AI (docs/SOUNDS.md).

**Generative AI, live: none.** The shipped build has no key field and no AI writer; a test holds that
(`src/main/releaseBuild.test.ts`). Everything it writes while you play comes from templates and the simulation.

**Mature content.** Hockey fights with bare fists. Punches leave red marks, bruises and black eyes, and about one fight in four
opens a cut on the brow, nose or lip that bleeds, with a few drops on the sweater. "Blood in fights" in Settings turns the
blood off (it is on by default). No blood on the ice, no gore. Players are hurt by hits. No gambling, no drugs, no sexual
content. Card packs are earned in the career and never sold; if the survey asks about random items, say exactly that.

## System requirements (measure before submitting; do not guess)

- OS: Windows 10/11, 64-bit. No Mac or Linux build at launch.
- CPU, RAM, GPU, disk: still to be measured on a modest machine.

## Graphical assets

Sizes read on Valve's public pages 2026-12-28 (`/standard`, `/libraryassets`, `/community`, `/rules`) and 2026-12-27 (`/trailer`).

| Asset | Size | Needed | Rules that matter | Draft |
|---|---|---|---|---|
| Header capsule | 920×430 | yes | art, name, nothing else: no quotes, scores, awards or "wishlist now" | done, 28 December |
| Small capsule | 462×174 | yes | shown down to 120×45: the name should nearly fill it | done, 28 December |
| Main capsule | 1232×706 | yes | as the header | done, 28 December |
| Vertical capsule | 748×896 | yes | as the header | done, 28 December |
| Page background | 1438×810 | no | quiet; Steam tints it | done, 28 December |
| Screenshots | 1920×1080 or more, 16:9, at least 5 | yes | only the game itself: no concept art, no added words. Mark at least 4 "suitable for all ages" | 12 taken, in the order to upload them |
| Trailer | up to 1920×1080, 30 or 60 fps, H.264, 5,000 kbps or more, AAC | yes | the first one should be mostly gameplay | first full cut |
| Trailer thumbnail | 1920×1080 frame of the video | no | no words | done |
| Library capsule | 600×900 | yes, before release | name, no other words | done, 28 December |
| Library header | 920×430 | yes, before release | as the header | done, 28 December |
| Library hero | 3840×1240 PNG | yes, before release | **no words at all**; keep what matters in the middle 860×380 | done, 28 December |
| Library logo | 1280 wide and/or 720 tall, PNG | yes, before release | the name only, clear background | done |
| Shortcut icon | 256×256 ICO or PNG | yes | | done |
| App icon | 184×184 JPG | yes | | done |

Max chose the cover on 2026-12-28: the captain in black lifts the Cup, with the name in forged white (`forged`; `steel` is one
word away). `scripts/release/store/store-set.py` lays out every size from it, checks sizes and formats, and makes the contact
sheet (`build/steam-store/overview-store-set.jpg`; the files are in `build/steam-store/final/`); the tall and the very wide ones use the same picture with more room painted round it, the picture itself untouched.
The bought player model never went into an image tool and never left the machine. The screenshots are
straight from the game on the fictional league; only the light show is cut in to lose the window's edge. The words on the
manager screens and the names on the ice were checked against the real roster database with `real-names.py`.

## Trailer

`build/steam-store/trailer/trailer-main-2.mp4` is the second cut: 74.9 seconds, 1080p, 60 fps, H.264 and AAC, with a copy under 30 MB
beside it (`-small`), a picture every half second (`-sheet.jpg`) and the shot list (`-shots.txt`). Eight seconds of play and the name, the
manager's year (club, scouts, draft, free agents, trade, lines, numbers, prospects, cards, uniforms) with play in between, the final, the
Cup, the banner, the title.

- Takes: `scripts/release/store/trailer-takes.json`, filmed with `scripts/dev/broadcast-film.mjs`. Screens: `app-shots.mjs`.
- `trailer-cut.json` already holds the third cut (deke to the red light, both men in the trade, the pace chart, mods named); it is rendered once Max's notes on cut 2 are in.
- Story trailer: `story-cut.json` is a 10-second sample (`story-sample-1.mp4`, song Final Surge from 2:00), one man at 18 and at 36 in the same play. The whole story's shot list, a proposal: `story-shots.txt`.
- Cut and sounds: `trailer-cut.json`. `trailer-sound.py` mixes the song with the game's own recordings and measures the result
  (-14 LUFS); `trailer.py` makes the film. Both leave every tag out of what they write: the song's file carries an account name.
- Music: "decisive lift", an instrumental made with Suno, from its 9.55th second to the end. It belongs in the AI disclosure. The song file is never in git.
- Faces come from the made-up face pool. Every 3D shot is chosen with `scripts/dev/film-meter.mjs` (jumps, slides, men through men) and then looked at.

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

Max decided on 2026-12-27 that the 3D is good enough to lead with, so the page does. That replaces the line in
docs/RELEASE-PLAN.md §2d that keeps 3D off the page.

## Max's steps in Steamworks

1. Create the app with the name above (the $100 fee gives one app credit).
2. Store Page Admin: paste the text, set tags, genre, languages, release-date display.
3. Upload the graphical assets and the trailer.
4. Fill the content survey, including the AI section.
5. Mark the page ready for review. Valve takes 3 to 5 business days; submit at least 7 business days before the
   page should go live. Then Max presses the button to publish it as Coming Soon.
