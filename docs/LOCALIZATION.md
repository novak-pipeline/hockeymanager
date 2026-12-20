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

## How slice 2 translates prose with slots intact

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

Add `xx.ts` (typed `Messages`, or `PartialMessages` while in progress), register it in `LANGUAGES`
and `TABLES` in `index.ts`, run `npx vitest run src/renderer/i18n` and
`node scripts/dev/i18n-overflow.mjs --lang=xx`.
