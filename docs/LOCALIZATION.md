# Localization

Owner-approved 2026-12-20: German, French, Swedish, Finnish, Czech, Russian and more, in the hockey voice
of each language, with template slots intact and an overflow checker. This doc is the plan and the
handoff between slices.

## Slice 1 (done): foundation + UI chrome in German

**Module:** `src/renderer/i18n/` — no dependency.

- `index.ts`: `t(key, vars)`, `useT()`, `useLanguage()`, `setLanguage()`, `tIn()`, `tMaybe()`.
  `{slot}` interpolation; plural sets `{ one, few, many, other }` picked by `Intl.PluralRules` on
  `vars.count` (Czech and Russian need `few`/`many`; the test enforces each language's categories).
  English is the source and the fallback; an unknown key renders a humanized label, never the raw key.
- `en.ts`: the source of truth (flat keys). `de.ts`: typed `Messages`, so a missing German key is a
  compile error as well as a test failure.
- `columns.ts`: `col('GP')` maps a table's English column head to a `col.*` key. `SortTh`/`SortHeaders`
  call it, so every sortable table in the game translates its shared stat vocabulary for free;
  unmapped heads pass through in English.
- `continueLabel.ts`: the engine builds the Continue label in English (`career.ts`, and
  `beatGates.ts` matches it verbatim), so the renderer maps each known shape to a key. A test reads
  the label block in `career.ts` and fails if a new literal has no rule.
- `components/format.ts` `fmtDate` uses the locale's short date when the language is not English.

**Setting:** Settings → Language (also reachable from the title screen's Settings). Stored in
localStorage `hm.language` next to the theme (app settings in userData, never in a career save) and
applied live: `App` subscribes with `useLanguage()`, so the whole tree re-renders.

**Translated:** the Rinkside front end (title screen with hero card, LED ticker, menu, key hints and
footer; the three new-career steps World / Club / Contract with the MenuKit step markers; the loading
cards), save manager, Settings (both the title-screen tabs and the in-career page), sidebar and page
tabs, top bar (record, phase, next game, beat chips, Office/Back/Save/Saves, sim controls, Continue in
all its engine shapes, including the deadline clock time), the processing overlay's buttons, every
literal screen header, standings tabs, and the column heads of every sortable table plus every plain
`<th>` whose head is in the shared column vocabulary (Squad, Dashboard, Data Hub, World, Scouting,
History, Match Center and others). Screen bodies (buttons, filters, empty states inside a screen) are
slice 2 along with the prose.

**Not translated, by design:** the brand wordmark; team, league, conference and division names
(database content).

**German conventions:** DEL/Eishockey-News stat abbreviations: Sp, T, V, P/Pkt, SM, S/N/NnV, ÜZ/UZ
(Überzahl/Unterzahl), GTS, Fang%, Sch, Eiszeit. Hauptrunde, Sommerpause, Kader, Taktik & Reihen,
Torhüter, Kabine; "Cap" where the box is tight (Gehaltsobergrenze in prose). Slice 2's prose should
use Bully, Vorlage, Verteidiger, Stürmer the same way.

**Overflow checker:** `npm run build && node scripts/dev/i18n-overflow.mjs [--lang=de] [--quick]`.
Runs the real app with scratch `HOCKEY_USER_DATA`, `HOCKEY_OFFSCREEN=1`, `HOCKEY_MUTE=1` and
below-normal priority; walks title, settings (and checks the live switch), new career, club picker,
then every sidebar destination and its page tabs plus the save manager; screenshots each and
reports text that is clipped (overflow hidden/ellipsis) or spills out of its control's content box or
a clipping ancestor. Exit code 1 on any CHROME finding (text that is one of the language's strings);
English engine text and names are listed as CONTENT for information. Marquees (the LED ticker) are
skipped. The top bar's Continue ellipsizes below 1450px by design (full text in its tooltip), so the
German Continue labels are kept to about 23 characters: "Weiter — Camp-Testspiel".

## Slice 2 (done 2026-12-20): five more languages, prose per variant, the slot gate

**UI languages:** `fr` (Québec/RDS vocabulary), `sv` (SHL/C More), `fi` (Liiga/MTV), `cs` (ČT sport/iSport),
`ru` (KHL TV/sports.ru) join `en` and `de`: all 993 keys each (826 at the slice, plus the QoL branch's 166 translated 2026-12-20: save recovery, accessibility, shortcuts, problem report, rating help, the GM Encyclopedia) (`src/renderer/i18n/<lang>.ts`, typed
`PartialMessages`). German must stay complete; the slice-2 languages may trail English by at most 3% of the
keys (a key added on another branch merges cleanly and shows English until translated, never raw). The
picker in Settings lists all seven by their own names; the choice persists in localStorage `hm.language`.

**Formats per locale:** `fmtMoney` uses `Intl.NumberFormat` compact currency outside English ("3,5 M $",
"3,5 млн $", "3,5 Mio. $"); `fmtDate` the locale's short date; `fmtNum(n)` is new for plain numbers.
Engine prose formats its own slots (below).

### Prose: the format

Selection never changes. The engine still picks from the **English** pool (ids, conditions, specificity,
the no-repeat ledger); only the words of the picked variant are swapped, per variant, at the moment of
selection (`selectVariant`, `pickStable`, `pickFresh`, `pickSeasonal`, the draft room's rotation):

```
src/engine/story/l10n/pools/<lang>.json
{
  "lang": "fr",
  "slotValues": { "pos": { "defenceman": "défenseur" }, "suffix": { " (OT)": " (Prol.)" } },
  "variants": {
    "gs.cb.a": { "text": "En retard de {deficit}, puis la victoire : {score} contre {opp}",
                 "src": "1a2b3c4d", "review": "optional: why a native should look" }
  }
}
```

- A translator edits only this JSON: no code, no conditions (a translation can't carry any, the check
  rejects any key other than `text`, `text2`, `src`, `review`).
- **Fallback is per variant**: an id with no translation, a partial one (text2 missing), or one whose slots
  differ from the English shows the English variant, never a key. `src` is a hash of the English it was
  translated from; when the English changes the check lists the line as stale.
- Text already written stays in its language (saves hold finished strings); the renderer tells the worker
  the UI language with the additive protocol message `setLanguage` and new prose follows.
- `say(variant, slots)` renders one fixed mail; literal mail moved out of `career.ts` into
  `career/frontOfficeMail.ts` this way (welcome, free agency opening, the frenzy and its list items, day two,
  AI extension headline, captaincy, recall, assignment, trade replies, the result line). English output is
  byte-identical.

### Prose: the grammar (`l10n/grammar.ts`, tested in `l10n.test.ts`)

- **Plural blocks** in a translation: `{saves, plural, one {# zákrok} few {# zákroky} many {# zákroku} other {# zákroků}}`,
  chosen with `Intl.PluralRules` for the locale; `=N {…}` exact matches; `#` prints the value; other slots
  allowed inside a branch. The block counts as its slot for the parity check.
- **Counted nouns** the engine writes in English ("6 games", "1 week") are re-formed per locale and plural
  category: "6 zápasů", "2 матча", "21 матч", "6 ottelua", "6 Spiele" (games, weeks, days, goals, assists,
  points, saves, shots, seasons, years, minutes).
- **Names are never inflected.** `…Poss` slots arrive as the language's possessive where it has one that
  does not touch the stem (German "Smiths"/"Jones'", Swedish "Smiths"/"Jones") and as the bare name elsewhere;
  translations put names and clubs as the subject, after a colon or in apposition after a noun that carries
  the case ("hráč {name}", "команда {opp}", "Vastassa {opp}"). `…A` slots lose the English article.
- **Values re-formatted when the whole slot is one**: money ("$8.4 million" → "8,4 M $"), dates ("Oct 4" →
  "4 окт."), decimals (".934" → ",934"), grouped numbers, and `{score}` ("4:3" in de/cs/ru, "4–3" in sv/fi).
- **Words inside slots** (positions, injuries, terms, OT/SO) come from each file's `slotValues` glossary,
  exact English value → translation, in the one form the translations are written around.
- **Lists** in slots use `Intl.ListFormat` ("A, B a C") outside English (`proseList`).

### The check (`node scripts/dev/l10n-check.mjs`)

Runs `src/engine/story/l10n/l10nCheck.test.ts`: per language, every id names a real English variant (found by
`l10n/registry.ts`, an import glob over every exported `{id, text}` array in the engine), keeps exactly the
English slot set in `text` and `text2` (plural and callback blocks included), has text2 iff English does,
balanced braces, parseable plural blocks, no extra keys, no ambiguous id, glossary slots that exist. Writes
`docs/autopilot/l10n-coverage.md`. `L10N_EXPORT=<pool,…>` also writes the translator's worksheet
(`build/l10n/worksheet.json`: id, conditions, English, slots, src). Result on this slice: **0 errors, 0 stale**
in all six languages.

### Overflow at 1280x800 (`node scripts/dev/i18n-overflow.mjs --lang=xx`, now a true 1280x800 viewport)

57 screens per language (title, settings with the live switch, new career, club picker, contract, every
sidebar destination and its page tabs, save manager). Findings after the fixes in this slice:

| lang | chrome findings | what is left |
|---|---:|---|
| en | 2 | the welcome mail's subject ellipsizes in the dashboard card (59px), a staff line spills 2px |
| de | 3 | the same welcome subject (88px / 14px in the inbox list) and its body preview (clipped by design) |
| fr | 0 | |
| sv | 2 | welcome subject (41px) and body preview |
| fi | 0 | |
| cs | 2 | welcome subject (32px) and body preview |
| ru | 3 | welcome subject (82px / 157px) and body preview |

Every remaining finding is translated **mail text** in a one-line preview (a subject in the inbox list or
the dashboard's news card), which ellipsizes in English too; no UI label overflows. Fixed on the way: fi
"Pelaajistosuunnitelma" → "Kokoonpanot", fr "Boîte de réception" → "Courrier", "Planif. de l’alignement" →
"Plan d’effectif", "Clinique médicale" → "Clinique", "Chronique ›", cs "Zdravotníci", "Plán soupisky", ru
"План состава", "Своб. агенты", and the title-screen "pick a league…" line in fi/fr/cs/ru. The checker used to
ask for a 1440x900 window and got 1302x856 at 150% DPI; it now pins the page viewport (`--size=WxH`).

### What was translated first, and why

`src/engine/story/l10n/firstHour.harness.test.ts` (`L10N_RUN=1 [L10N_LANG=xx]`) plays a summer takeover to
the third regular-season game and counts every variant selected and every inbox item. English baseline
(seed 2029): 38 inbox items, 239 pool selections; most first-hour mail was literal `career.ts` text, so it
moved to `frontOfficeMail.ts`. Translated (212 variants × 6 languages, all at 100%):
front-office mail, the trade-rumour pools (`RUMOR_SPAWN_POOL`, `RUMOR_HOT_POOL`, the most-selected lines of
the first hour), result-mail headlines (`GAME_STORY_POOL`), one man's night (`PLAYER_NIGHT_POOL`), injuries
(`INJURY_POOL`), AI extensions (`AI_EXTENSION_NEWS`), the board's mail (`BOARD_DELEGATED_POOL`,
`BOARD_CONCLUDED_POOL`). That is 9.5% of the 2,219 English variants; in the first-hour run 18 of the 38 inbox
headlines (16 in Czech) and 15 whole items (13) come out in the chosen language (reports: `docs/autopilot/l10n-first-hour-<lang>.md`).

**Known gaps found by the run** (next slice, in traffic order): the result mail's BODY (scoreline +
`matchNight`/`matchReport` write-up) is still English under a translated headline; power rankings
(`expectations.ts`), season-begins and owner-mandate mail (career.ts filters those by English headline text —
give them a tag before translating), training camp / cut day / camp breaks mail, dev-camp mail, first-goal
lines (`matchNight.ts`), the Daily Beat (`beatPools.ts` heads/ledes, `GRADE_NOTE` view text), trade-desk
lines (`tradeRead.ts`, AGM pools), the board mail's appended objective sentence (English concatenation after
the pool body), `{gmStyle}` labels. The English "OT loss" headline also fires on shootout losses; the
translations are worded to stay true ("one point"), the English is not.

## Where the engine prose lives (slice 2+)

All of it is composed in English inside the engine (worker side) and arrives as finished strings in
the views, so the renderer cannot translate it after the fact without losing the slots.

| Surface | Source |
|---|---|
| Inbox mail, staff/board/scout mail | `src/engine/story/inboxBeats.ts`, `career.ts` (inbox pushes), `engine/league/*` |
| News, Feed posts, beat writers, pundits | `engine/story/feedWriter.ts`, `beatWriter.ts`, `beatPools.ts`, `beatDesk.ts`, `pundits.ts`, `mediaCast.ts` |
| Game stories, match reports, chronicle | `engine/story/gameStory.ts`, `matchReport.ts`, `chronicle.ts`, `records.ts` |
| Scenes, meetings, phone calls, pressers | `engine/story/clubScenes.ts`, `coachQuotes.ts`, `pressQuestions.ts`, `pressFallback.ts`, `reactionVoice.ts`, `tradeTalk.ts`, `decisionEvents.ts` |
| Biographies, Wrapped | `engine/story/biography.ts`, `staffBiography.ts`, `wrapped.ts`, `wrappedCopy.ts` |
| Live commentary | `src/render2d/commentary.ts`, `src/renderer/lib/announcer.ts` |
| Variant pools and selection | `engine/story/contentEngine.ts` (hand-authored pools, no-repeat ledger) |
| Engine-built UI labels | `continueLabel` (career.ts), phase/role/status labels in `engine/career/buildViews.ts` |

## How slice 2 translates prose with slots intact (the original plan; what shipped is above)

1. **Variant pools become per-language pools, not translated strings.** A pool is authored per
   language with the same variant ids and the same conditions; `contentEngine.select()` takes a
   `lang` and falls back to the English pool for a missing id. Never machine-translate a line and
   never concatenate translated fragments: German word order and case break fragment joins.
2. **Slots stay named and the facts stay in the engine.** Templates keep `{player}`, `{goals}` etc.;
   the parity test in `i18n.test.ts` generalizes to pools (same id → same slot set). Grammatical
   helpers in `engine/story/prose.ts` (possessive, list joins, ordinals, sentence end) become
   per-language functions (`listJoin('de')` → "A, B und C"; no English possessive `'s`).
3. **Language reaches the worker additively.** Add `setLanguage(lang)` to the worker protocol
   (additive; the contract is frozen otherwise) and keep generated text in the save in the language
   it was written in; only new text uses the new language.
4. **Engine-built labels move to keys.** Views gain optional `labelKey` + `labelVars` fields beside the
   existing English string (additive to `views.ts`), starting with `continueLabel`; the renderer
   prefers the key and `continueLabel.ts` can then be deleted.
5. **Measure, don't assert.** Run the prose-audit harness per language (banned-tells lists per
   language), and the overflow checker per language; Finnish and German are the long ones, Russian
   needs Cyrillic font coverage checked in the shell fonts.

## Adding a language

UI: add `xx.ts` (`PartialMessages`), register it in `LANGUAGES` and `TABLES` in `src/renderer/i18n/index.ts`.
Prose: add `xx` to `ProseLang`/`PROSE_LANGS`/`PROSE_LOCALE` (`src/engine/story/l10n/lang.ts`), an
`l10n/pools/xx.json` (`{"lang":"xx","variants":{}}`) imported in `localize.ts`, and the language's counted
nouns and score separator in `grammar.ts`. Then `npx vitest run src/renderer/i18n src/engine/story/l10n`,
`node scripts/dev/l10n-check.mjs`, and `node scripts/dev/i18n-overflow.mjs --lang=xx` (1280x800 by default).

## Lines for native review

Machine-uncertain lines, marked at the source (`// REVIEW:` in the UI files, `"review"` in the pool JSON). A native
speaker confirms or rewrites, then deletes the mark. Regenerate the prose half with `node scripts/dev/l10n-check.mjs`
(`docs/autopilot/l10n-coverage.md`).

| lang | where | why |
|---|---|---|
| fr | UI `col.takeaways` | no settled French abbreviation for takeaways (récupérations) |
| fr | UI `col.giveaways` | revirements; abbreviation not standard on RDS |
| fr | UI `continue.blueRed` | intra-squad Blue-Red scrimmage; Québec camps say "match intraéquipe" |
| fr | UI `continue.rfasUndecided` | JAAC (joueur autonome avec compensation) is the RDS term for RFA |
| fr | UI `ach.firstPick.name` | "on the clock" — Québec draft coverage says "c’est à vous de choisir"; idiom uncertain |
| sv | UI `col.sog` | SHL sites usually write "Skott" or "SOG"; SKT chosen for width |
| sv | UI `col.takeaways` | erövrade puckar; no fixed SHL abbreviation |
| sv | UI `col.giveaways` | tappade puckar; no fixed SHL abbreviation |
| sv | UI `continue.blueRed` | Blue-Red intra-squad games; Swedish camps say "internmatch" |
| sv | UI `ach.drafted100.name` | wordplay on 'homegrown hundred'; "hundring" may read oddly |
| fi | UI `nav.rosterPlanner` | short sidebar form of Pelaajistosuunnitelma (roster planner), fits 1280px |
| fi | UI `col.takeaways` | kiekonriistot; Liiga has no fixed short form |
| fi | UI `col.giveaways` | kiekonmenetykset; Liiga has no fixed short form |
| fi | UI `col.gaa` | Liiga sites vary between PMK, KA and GAA for goals-against average |
| fi | UI `continue.blueRed` | Blue-Red intra-squad scrimmages; Finnish camps would just say "sisäiset harjoituspelit" |
| cs | UI `title.tagWire` | news-wire tag; 'Zprávy' loses the agency-wire flavour |
| cs | UI `nav.waiverWire` | Czech NHL coverage keeps 'waivers' untranslated |
| cs | UI `col.ability` | current ability; 'Kvalita' vs 'Schopnosti' unsure which reads better |
| cs | UI `col.toi` | ČnL (čas na ledě) is used on Czech stat sites but less standard than TOI |
| cs | UI `col.hits` | iSport says 'hity'; ČT tends to 'bodyčeky' |
| cs | UI `col.otl` | PP = prohry po prodloužení in Czech tables, but clashes visually with English PP |
| cs | UI `col.shotsAgainst` | "střely na branku" for shots against; hokej.cz style may differ |
| cs | UI `col.capHit` | Czech media often keep "cap hit"; this is a calque |
| cs | UI `nav.combine` | NHL Combine; Czech press writes 'kombajn' or keeps 'Combine' |
| cs | UI `nav.cardBinder` | collectible card binder; 'album' may not match the UI metaphor |
| cs | UI `continue.blueRed` | camp intra-squad 'Blue-Red' games, literal rendering |
| cs | UI `continue.rfasUndecided` | RFA kept as in Czech NHL coverage ("chránění volní hráči" in prose) |
| cs | UI `combine.attended` | 'in the room' rendered as 'v sále' (testing hall) |
| cs | UI `board.leanTitle` | 'the room' = scouting staff; rendered as skauti |
| cs | UI `ach.rivalryOwned.name` | 'Pán derby' assumes the rival is a derby opponent |
| cs | UI `ach.goalieWhisperer.name` | pun on 'horse whisperer'; 'zaříkávač' is the nearest Czech idiom |
| cs | UI `gm.iv.yourName` | 'name' = reputation; 'jméno' works idiomatically but could read as literal name |
| ru | UI `title.tagWire` | news-wire tag; 'Лента' loses the agency-wire flavour |
| ru | UI `nav.dynamics` | FM 'Dynamics' (squad harmony); Russian FM uses 'Атмосфера' but unsure |
| ru | UI `col.ability` | current ability; 'Уровень' vs 'Мастерство' unsure which reads better |
| ru | UI `col.ppp` | "очки в большинстве"; ОБ also reads as "отражённые броски" in goalie tables |
| ru | UI `col.hits` | СП = силовые приёмы as on KHL protocols |
| ru | UI `col.otl` | ПО = поражения в овертайме; KHL tables also split ПБ (shootout), here merged |
| ru | UI `col.shutouts` | 'Сух' for shutouts; KHL stat pages vary (И0 / Сух) |
| ru | UI `col.capHit` | sports.ru uses 'кэпхит' colloquially; may read as slang |
| ru | UI `nav.combine` | NHL Combine; sports.ru writes 'комбайн' / 'скаутский комбайн' |
| ru | UI `nav.cardBinder` | collectible card binder; 'альбом' may not match the UI metaphor |
| ru | UI `continue.blueRed` | "Blue-Red scrimmages" rendered as the usual Russian term for intra-squad games |
| ru | UI `continue.rfasUndecided` | RFA kept in Latin; sports.ru writes "ограниченно свободные агенты" in prose |
| ru | UI `board.leanTitle` | 'the room' = scouting staff; rendered as скауты |
| ru | UI `scoutTrips.back` | 'Back from' heading before an event name; 'Вернулся с' needs a genitive-ready noun after it |
| ru | UI `ach.captainNamed.name` | Russian captain letter is «К» on KHL jerseys; NHL-style 'C' may be preferred |
| ru | UI `ach.rivalryOwned.name` | free rendering of 'Rivalry owned' |
| ru | UI `ach.goalieWhisperer.name` | pun on 'horse whisperer'; 'заклинатель' is the nearest idiom |
| ru | UI `gm.iv.yourName` | 'name' = reputation; rendered as 'репутация' throughout gm.name.* |
| ru | UI `gm.legacy.hallBar` | ru "one" also covers 21, 31…, so it keeps {count} instead of English "one more season gets you there, or a Cup" |
| de | prose `fo.frenzy` | "FRENZY" als "KAUFRAUSCH": Ton prüfen |
| de | prose `fo.assign.waivers` | "durch den Waiver gerutscht": DEL has no waivers; check the idiom |
| de | prose `fo.res.otl.home` | "OT loss" als "ein Punkt" wiedergegeben: das Suffix sagt schon n.V./n.P., und "Niederlage n.V." wäre nach Penaltyschießen falsch |
| de | prose `rum.seller.b` | "{team}-Kader" als Bindestrich-Kompositum mit Klubnamen: prüfen, ob das natürlich liest |
| de | prose `rum.hot.seller.d3` | "The {cap} question" umgestellt zu "{cap}: Die Frage, …" |
| de | prose `gs.bl.d` | "The one that got away" frei übertragen ("Da war mehr drin") |
| de | prose `gs.gr.b` | "Outshot, not outscored": Wortspiel nicht erhalten |
| de | prose `pn.ht.f` | Kappen aufs Eis ist eine nordamerikanische Tradition: Formulierung prüfen |
| de | prose `pn.bn.b` | Scorer-Notation "{goals}+{assists}" statt "G/A" |
| de | prose `inj.dtd.d` | "Wegen {injury}" ohne Artikel (Schlagzeilenstil): prüfen |
| de | prose `inj.long.c` | Satz beginnt mit der artikellosen Diagnose ("Gehirnerschütterung, und …"): prüfen |
| fr | prose `fo.frenzy` | « FRENZY » rendu par « FRÉNÉSIE » : à valider face au ton de RDS/TVA |
| fr | prose `fo.res.otl.home` | « OT loss » rendu par « un point au classement » : le suffixe dit déjà prol. ou TB, et « défaite en prolongation » serait faux après des tirs de barrage |
| fr | prose `rum.seller.b` | titre restructuré pour éviter l'article devant le nom du club |
| fr | prose `rum.hot.j` | « played his way onto the market » : tournure à valider |
| fr | prose `rum.hot.seller.d3` | « The {cap} question » : tournure à valider |
| fr | prose `ax.r.a` | RFA rendu par « autonomie avec compensation » (terme de la presse québécoise) : à valider |
| fr | prose `gs.cb.big.a` | « Three down » gardé à trois buts comme l'anglais, même si l'écart peut être plus grand |
| fr | prose `gs.bl.d` | « The one that got away » : idiome rendu librement |
| fr | prose `gs.gr.b` | « Outshot, not outscored » : jeu de mots non conservé |
| fr | prose `pn.ht.f` | tradition des casquettes lancées : formulation à valider |
| fr | prose `pn.ht.h` | « torches for three » : image du feu à valider |
| fr | prose `pn.bn.b` | abréviations B/A pour buts/aides : à valider |
| fr | prose `inj.dtd.c` | {area} est glosé sans article (blessure/maladie, féminins) : « avec une {area} » |
| fr | prose `inj.short.d` | « week-to-week » : tournure québécoise à valider |
| sv | prose `fo.frenzy` | "FRENZY" återgivet som "RUSCH": kontrollera tonen |
| sv | prose `fo.res.otl.home` | "OT loss" återgiven som "men en poäng": suffixet anger redan förl./str., och "förlust i förlängning" vore fel efter straffar |
| sv | prose `rum.seller.b` | "ett {team}" (neutrum framför lagnamn) som i "ett tandlöst Frölunda": kontrollera att det läses naturligt |
| sv | prose `rum.hot.expiring.c3` | "i {name}" (= "in {name}") kan låta anglicistiskt |
| sv | prose `ax.u.a` | UFA omskrivet ("helt fri att skriva på var han ville"): kontrollera mot svensk NHL-bevakning |
| sv | prose `gs.bl.d` | "The one that got away": idiomet översatt fritt |
| sv | prose `gs.gr.b` | "Outshot, not outscored": ordleken inte bevarad fullt ut |
| sv | prose `gs.gs.g` | "kanonaden" för "rout": kontrollera |
| sv | prose `pn.ht.f` | kepsar på isen är en nordamerikansk tradition: kontrollera formuleringen |
| sv | prose `pn.so.c` | rubriken anger skottantalet i parentes i stället för "stops all {saves}" |
| sv | prose `inj.long.d` | "Ingen {name} på {games}" som rubrik för "lost for": kontrollera tonen |
| fi | prose `fo.frenzy` | RYNTÄYS for FRENZY: check it reads as a market headline |
| fi | prose `fo.captain` | joukkueessa + nominative club name (no inflection allowed); check it reads naturally |
| fi | prose `fo.res.otl.home` | jatkoaikatappio also used for shootout losses (suffix vl) — as in the English 'OT loss' |
| fi | prose `rum.unhappy.b` | seurasta + nominative club name: forced by the no-inflection rule |
| fi | prose `rum.unhappy.c` | space-hyphen compound after a club name ('{team} -leiristä'); correct orthography, but check it is acceptable |
| fi | prose `rum.hot.expiring.c` | 'kirjan vanhin kauppa' is a literal carry of 'the oldest trade in the book'; check the idiom lands |
| fi | prose `rum.hot.expiring.c2` | space-hyphen compound '{team} -paidassa'; check it is acceptable |
| fi | prose `ax.r.b` | 'seuran {pos} pysyy' places the position word in apposition to avoid inflecting it |
| fi | prose `ax.r.e` | karsintatarjous for 'qualifying offer': check the term Finnish NHL coverage uses |
| cs | prose `fo.frenzy` | ŠÍLENSTVÍ for FRENZY: check it works as a market headline |
| cs | prose `fo.assign.waivers` | "prošel waivers": anglicism used in NHL coverage; check |
| cs | prose `fo.res.otl.home` | 'Prohra za bod' chosen so it stays true for overtime (pp) and shootout (sn) losses alike |
| cs | prose `rum.seller.c` | 'ztrácí kontakt' for 'slip out of it' (the playoff race): check |
| cs | prose `rum.hot.expiring.c` | 'nejstarší obchod v učebnici' carries 'the oldest trade in the book' literally |
| cs | prose `rum.hot.unhappy.c3` | '{pos} v letech' renders 'a {pos} his age' so the position word stays nominative |
| cs | prose `rum.hot.seller.d3` | 'Otázka jménem {cap}' to keep the money slot uninflected; check it reads |
| cs | prose `ax.r.b` | chráněný / nechráněný volný hráč used for RFA / UFA; check against Czech NHL coverage |
| cs | prose `gs.cb.ot.b` | 'bral i druhý bod' for 'take the extra point' (the OT-win point) |
| cs | prose `pn.ht.h` | 'spálil' (burned) for 'torches': check the slang |
| cs | prose `pn.bn.c` | 'zaplnil zápis o utkání' for 'fills the scoresheet': check the idiom |
| ru | prose `fo.welcome.summer` | 'лагерь развития' for development camp: check the usual Russian term |
| ru | prose `fo.res.otl.home` | 'после основного времени' chosen so it covers both OT (ОТ) and shootout (Б) losses |
| ru | prose `rum.hot.expiring.b` | no settled Russian word for a deadline 'rental'; rendered as 'усиление на остаток сезона' |
| ru | prose `rum.hot.expiring.c` | 'старейшая сделка в учебнике' carries 'the oldest trade in the book' literally |
| ru | prose `rum.hot.unhappy.c3` | position given in parentheses (амплуа ({pos})) so the glossed word stays nominative |
| ru | prose `rum.hot.unhappy.d2` | 'молод ({age})' keeps the age number uninflected; reads a little clipped |
| ru | prose `gs.cb.d` | 'От минус {deficit}' keeps the deficit a bare number; check it reads as a headline |
| ru | prose `gs.cb.ot.b` | 'второе очко' for 'the extra point' (the point for the OT win) |
| ru | prose `pn.bn.e` | 'дирижировал игрой' for 'runs the show': check the idiom |
| fr | UI `keys.matchClip` | "clip" wording for saving a moment may read oddly |
| fr | UI `help.attr.stickChecking` | poke check has no settled Québec term; rendered as "coups de bâton pour déposséder" |
| fr | UI `ency.rfaUfa.title` | JAAC/JASC acronyms; RDS often spells out "joueur autonome avec/sans compensation" |
| fr | UI `ency.elc.body` | the ELC slide rendered as "glissement"; RDS usage uncertain |
| sv | UI `keys.reportShortlist` | nav.shortlist is "Bevakningslista", which also reads as watch list; shortlist and watch list may need two words |
| sv | UI `help.attr.blocker` | stöthandskesidan; broadcasters also say "brädsidan" |
| sv | UI `ency.offerSheets.title` | kept English "offer sheet" as Swedish NHL coverage does; no Swedish term |
| sv | UI `ency.elc.body` | the ELC slide kept as "sliden" |
| fi | UI `help.attr.slapShot` | "lämäri" is broadcast slang; written style may prefer "lyöntilaukaus" |
| fi | UI `ency.offerSheets.title` | offer sheet kept English as Finnish NHL coverage does |
| fi | UI `ency.elc.body` | the ELC slide rendered as "liukuminen" |
| cs | UI `help.attr.slapShot` | "golfák" is colloquial; ČT also writes "střela golfovým úderem" |
| cs | UI `help.attr.stickChecking` | poke check rendered as "vypíchnutí puku" |
| cs | UI `ency.offerSheets.title` | offer sheet kept English as Czech NHL coverage does |
| cs | UI `ency.elc.body` | the ELC slide rendered as "posun smlouvy (slide)" |
| ru | UI `help.attr.deflections` | "подставки" vs "переправления" for deflections |
| ru | UI `help.attr.stickChecking` | poke check rendered descriptively |
| ru | UI `ency.offerSheets.title` | spelling varies: "офер-шит" / "оффер-шит" |
| ru | UI `ency.elc.body` | the ELC slide rendered as "сдвиг контракта" |
