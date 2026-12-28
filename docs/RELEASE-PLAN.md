# Release plan — Hockey Manager 1.0 on Steam

**Status: APPROVED 2026-12-03 — Max approved the scope cuts in §2 ("Approve the cuts").**
Owner: Hockey Game chat. Life-vault charter: `K:\Life-Knowledge\Projects\Hockey Manager.md` (its milestone table
mirrors §3 and is what the home dashboard shows).

**Target release: Thursday 2027-04-15**, around the start of the 2027 NHL playoffs. The league hasn't published the
2027 playoff start; when it does, move the date to match, no later than 2027-04-01 (Steam locks the release date
two weeks out, see §3).

**Budget reality.** About 4.5 months, part-time, on a usage window: 1–2 agents at a time, never swarms. Planning
figure: **~3 focused sessions a week**, so about **30 game-work sessions** between plan approval (12-12) and content
lock (03-01), after store-page work. The must-pass list below is sized to ~30 sessions. Anything that doesn't fit
is cut, not squeezed.

---

## 1. The rule for 1.0

1.0 is the game as it stands (feature freeze since 2026-07-22, `docs/EXCELLENCE.md` is the bar) made **trustworthy,
legal and welcoming**: it installs from Steam and runs, never loses a save, ships no real NHL names, has no dead
buttons, and the first hour lands. Depth bars that need new writing or new systems go in only if time is left.
After launch, `EXCELLENCE.md` keeps working as the post-1.0 queue.

## 2. Scope

Each line names the bar it serves. Sessions (s) are estimates.

### 2a. Must pass for 1.0 (~30 s)

| # | Item | Bar | Check | s |
|---|---|---|---|---|
| M1 | **Shipped database is fictional.** Default league has no real NHL/NHLPA names, logos or marks; the EHM importer, mod-refresh scripts and mod data are left out of the build; real rosters stay a community mod. The 10-season autopilot also runs green on the fictional league, not just the dev EHM import. | Principle 5, B4.1 | grep of the packaged build for real club/player names = 0; autopilot 10/10, 0 critical on the fictional league | 3 |
| M2 | **No BYO key, no live AI in 1.0.** Hide the Settings "Press Pass" panel (BYO API key, writer model). The local writer and neural voice are already default-off; for 1.0 they're hidden too (dev flag only). | no-BYO-key rule, B1.4 | packaged build: no key field, no writer/voice toggles; `electron-builder.yml` still excludes the optional native LLM | 1 |
| M3 | **Steam AI disclosure written.** With M2, 1.0 has no *live-generated* AI content. *Pre-generated* content (game text, code and any art made with AI tools during development, all reviewed by hand) is disclosed in the content survey's Generative AI section. | Steam rule | survey filled in before store review | 0.5 |
| M4 | **tsc debt to 0** (baseline 2026-12-03: **177 web / 157 node**, fresh cache) on both `tsconfig.web.json` and `tsconfig.node.json`, including the honest fix for the 4 correct-code-wrong-type errors (widen `Lines` to `PlayerId[][]`; keep the empty-line guards). Then make `npm run typecheck` real so the gate holds. | B7.1 | fresh-cache counts 0 / 0 | 6 |
| M5 | **Saves are safe.** Autosave (each new game day / phase change, rotating slots; there is no autosave today); a save-format version stamp with a rule that every 1.x loads every 1.0+ save (roundtrip test per version); `tradeOffers` into the snapshot (desk offers are lost on save today). | B7.4 | saves.test + a 1.0-save fixture loaded by every later build | 2 |
| M6 | **First hour.** B1.2: the first session ends on a hook (first game, a crisis or a promise), never on paperwork. B1.3: one-line contextual hints for players who haven't played FM, no tutorial mode. | B1.2, B1.3 | Max's 60-minute first-hour playtest on the RC: launch to first decision < 3 min, hook at the end | 3 |
| M7 | **Story floor.** Decision events from ~21 to **35** (each a real tradeoff with a delayed callback; tests as today). Prose audit green on the 30 most-seen triggers (≥ 8 variants, no verbatim repeat in a season). | B5.5 (cut from 50), B4.5, gap 10–11 | event count ≥ 35; prose-audit report | 5 |
| M8 | **No dead levers on the default path.** Tactics that only the full sim reads are inert when the player just presses Continue (lever audit remaining (b)). Make them work in the quick sim, or label them "watched games only". | B7.3 | lever-audit rerun on the Continue path | 1 |
| M9 | **World holds up for 3 seasons.** AI clubs below the cap floor → 0 (3.8/season now in later years); points SD inside the NHL band in seasons 1–3 (20.3 mean over 10 now, band 12–16). | Principle 4, B7.3 | autopilot world-health table | 2 |
| M10 | **Release engineering for Steam.** Windows build as loose files for SteamPipe (Steam installs it, so no NSIS installer or auto-updater); depot + upload script; install and launch from the Steam client on a clean Windows account; crash log written to file; version shown in-game. Code signing becomes optional: Steam-delivered files usually don't trigger SmartScreen; confirm on the clean machine. | B1.4 | clean-machine install, launch, new career, save, quit, reload | 3 |
| M11 | **Real-app verification.** Click through everything merged since 11-06 that was never clicked (RFA prompt, roster stop, emergency fill, deadline-day clock); UI playtester visits every screen; measure B2.3 (full season delegated < 45 min). | B7.2, B2.3, B3.2, B3.4 | ui:snap / Playwright pass; timing log | 2 |
| M12 | **Speed.** Continue tick < 1 s in-season on the fictional league. | B7.5 | timing harness | 1 |
| M13 | **License audit.** npm dependencies, fonts, sound, 3D models (owner Fab assets: confirm the licence allows shipping inside a game, else exclude them), any model files. One third-party notices file in the build. | legal | `THIRD-PARTY-NOTICES` in the build; nothing unlicensed | 1 |

Already met and must **stay** green: B1.1 front door, B2.1 cadence, B2.2 beat gates, B4.1 autopilot (dev league),
B6.1–B6.2 match-night ritual, B7.6 one visual language.

### 2b. Nice if time (in this order, only after the must list is on track)

1. Market temperature + one-click counters (gap 8 remainder; feeds B3.2 deadline day).
2. Playoffs ×2: stakes framing, elimination-game dread, handshake line, bespoke Cup scene (gap 14, B3.3). Fits a
   launch at playoff time.
3. Decision events 35 → 50 (the original B5.5 bar).
4. Thanksgiving benchmark and season-act tone shifts (gap 16, B3.1).
5. Record chases surfaced as they happen (B4.3).
6. World holds for 10 seasons: points SD in band all decade, talent level held (top-200 falls 83.1 → 78.5 over
   10 seasons today), no 10-year 100-point streaks. This is the biggest risk for long-save reviews.
7. Steam Cloud saves via Auto-Cloud (configuration only, no SDK).
8. 3D match view as a labelled **beta** toggle, only if the jank-rubric reel passes by 02-01 (see cuts).
9. A watched game always leaves one persistent storyline (B6.3).
10. Freshness lever calibration (lever audit remaining (a)).

### 2c. After launch (1.x updates)

True development attribution (B2.4); rival-GM grudges and GM reputation as anti-cheese (B4.4); measuring 30 %
chronicle callbacks (B5.2); voice on phone / draft / pressers and the commentary booth (B5.4); lever audit (c) and
(d); nightly autopilot automation; Steam Deck / Proton check; Mac and Linux; achievements; real-roster mod
support and docs; mod DB 2025-26 history re-pull; one shared strength model across the three engines.

### 2d. Cut from 1.0 (not shipped, not promised on the store page)

- **Live AI of any kind**: BYO key, the local LLM writer, neural voices. Hidden, code kept.
- **Commentary booth** (shelved 2026-10-12).
- **3D as a headline feature.** The 2D match is the shipped view. 3D work is capped at **one session a week until
  2027-02-01**, then frozen; the reel decides whether it ships as a hidden dev view or a beta toggle (2b #8).
  Screenshots and trailer don't depend on it.
  **Changed by Max, 2026-12-27:** the 3D is good enough to lead the store page, its pictures and the trailer.
- **The Office hub**: ships only if it is stable as it stands; no new work. Otherwise the menu shell is the hub.
- **Steam Next Fest and a demo.** February 2027 Next Fest is cancelled; June 2027 (06-14 to 06-21) requires
  release *after* 06-21, so it doesn't fit an April launch. No demo for 1.0.
- **Decision events 50 → 35** for 1.0 (50 stays the 1.x target).
- Platforms: **Windows only** at 1.0.

## 3. Milestones (back-planned from 2027-04-15)

Steam facts used here (Valve docs read 2026-12-03, sources in §6): $100 app fee, then a **21-day wait** before a
first title can release; the tax interview can take **up to 30 days**; the store page must be submitted **at least
7 business days** before it goes live and review takes **3–5 business days**; a Coming Soon page must be public
**at least two weeks** before release; the build is reviewed only after the store page; a trailer is **required**;
the release date **can't be changed in the last two weeks**; an approved game doesn't release itself (someone
presses Release).

| Due | Milestone | Who |
|---|---|---|
| 2026-12-03 | Release plan approved (this doc, scope cuts in §2) — done | Max |
| 2026-12-15 | Steamworks started: partner account, NDA and distribution agreement, $100 app fee, tax interview, bank details. **Max does all of this himself.** Fee by 12-15 clears the 21-day wait by early January; tax may take to ~01-14. | Max |
| 2026-12-19 | Final game title decided (**done: Dynasty Hockey Manager**, store draft in `docs/STEAM-PAGE.md`); store description and tags drafted (Claude drafts, Max picks). Price **locked 2026-12-04: $19.99 USD**, 10 % launch-week discount ($17.99), Valve's suggested regional prices | Max + chat |
| 2026-12-31 | Store assets ready: header 920×430, small 462×174, main 1232×706, vertical 748×896 (page background 1438×810 optional), ≥ 5 screenshots at 1920×1080, trailer v1 (MP4 H.264, ≤ 1080p, gameplay first), shortcut icon 256×256, app icon 184×184, content survey incl. AI section | chat + Max |
| 2027-01-04 | Store page submitted for review (Valve's holiday period makes the earliest submit the safe one) | Max |
| 2027-01-15 | Store page live as **Coming Soon**, date shown as "April 2027"; wishlists start | Max |
| 2027-01-31 | Save safety (M5) and first hour (M6) done; M2/M3 done | chat |
| 2027-02-01 | Mid-point check: must list ≥ 50 % done or cut more; 3D frozen and its ship form decided | Max |
| 2027-02-15 | tsc 0/0 (M4); fictional league 10 seasons green (M1); world floor fixed (M9) | chat |
| 2027-03-01 | **Content lock**: every must item green; after this only bug fixes | chat |
| 2027-03-15 | **Release candidate**: soak (10-season autopilot on both leagues), save compatibility test, clean-machine Steam install, Max's first-hour playtest; library assets made (capsule 600×900, header 920×430, hero 3840×1240, logo PNG) | chat + Max |
| 2027-03-22 | RC build uploaded to the Steam default branch and submitted for build review | Max |
| 2027-03-29 | Build review approved (allows a week of review plus one round of fixes) | Valve |
| 2027-04-01 | Release date locked on Steam (last day it can move: check the NHL playoff date first); launch posts drafted | Max + chat |
| 2027-04-08 | Launch posts scheduled (Reddit r/hockey, r/tycoon, r/footballmanagergames, hockey Discords); creator keys sent | Max |
| 2027-04-15 | **Release** — Max presses Release on Steam | Max |
| 2027-04-22 | 1.0.1 hotfix out (crash and save reports from launch week) | chat |

Claude never touches the Steamworks account, payments, tax or bank forms, and never presses Release.

## 4. Known release blockers (from memory, mapped)

| Blocker | Where it's handled |
|---|---|
| BYO-key press mode visible to players | M2 |
| Steam AI-generated content disclosure | M3 (only pre-generated, because M2 removes live AI) |
| tsc debt to 0 | M4 |
| Save compatibility | M5 |
| First-hour experience | M6, verified by Max at RC |
| Real NHL names in the shipped game (found while planning) | M1 |
| No autosave exists (found while planning) | M5 |

## 5. Weekly cadence

One sync a week (Fridays), written by the Hockey Game chat to
`K:\Life-Knowledge\Syncs\<YYYY-MM-DD> Hockey Manager.md` from `Syncs/_template.md`. Proposals wait for Max's yes.

The sync checks, in this order:
1. **Milestones**: anything due in the next 14 days, anything past due → status `late` in the project note's table
   (the dashboard reads that table). Update `updated:` and `next:` in the note's frontmatter.
2. **Must list scoreboard** (one line each, measured, not asserted): tsc web / node counts (fresh cache);
   decision-event count; autopilot 10-season result on the fictional and the dev league (crit / major);
   AI clubs under the floor; points SD seasons 1–3; Continue tick ms; must items done / total.
   **Wishlists** (from 2027-01-15): Max reads the total and the week's adds from Steamworks and gives the sync the
   number; Claude never opens the account. Goal **10,000 by 04-15**, so about 750 a week. Under 3,000 at content
   lock (03-01) means the remaining weeks go to posts and creator outreach, not features. Wishlists are the best
   early sign of first-year sales.
3. **Risks**: anything that threatens a date in the next 4 weeks, and the cut that would protect it.
4. **Budget**: sessions used this week vs ~3; if two weeks run under, propose a cut at the next sync instead of
   letting the content lock slip.
5. **Blocked on Max**: Steamworks steps, decisions, playtests, one line each.

Sync status rule: `on_track` if no milestone is late and the must list is on pace; `at_risk` if one item is behind
by a week; `late` if a milestone date passed; `blocked` if only Max can unblock it.

## 6. Sources (Valve Steamworks docs, read 2026-12-03)

- App fee $100, recoupable: https://partner.steamgames.com/doc/gettingstarted/appfee
- Onboarding: 21-day wait after the fee, tax interview up to 30 days, coming soon ≥ 2 weeks:
  https://partner.steamgames.com/doc/gettingstarted/onboarding
- Coming Soon: ≥ 2 weeks before release; submit ≥ 7 business days before going live:
  https://partner.steamgames.com/doc/store/coming_soon
- Release process: store review 3–5 business days; store page before build review; manual release:
  https://partner.steamgames.com/doc/store/releasing
- Review process: https://partner.steamgames.com/doc/store/review_process
- Release date locks two weeks out: https://partner.steamgames.com/doc/store/release_dates
- Graphical assets: https://partner.steamgames.com/doc/store/assets ·
  https://partner.steamgames.com/doc/store/assets/standard · https://partner.steamgames.com/doc/store/assets/libraryassets
- Trailer required; ≤ 1920×1080, MP4/MOV/WMV, H.264 + AAC; can't release while one is converting:
  https://partner.steamgames.com/doc/store/trailer
- Content survey, Generative AI section (pre-generated vs live-generated):
  https://partner.steamgames.com/doc/gettingstarted/contentsurvey
- Next Fest: Feb 2027 cancelled; June 2027 is 06-14 to 06-21, registration 04-25, release must come after the fest:
  https://partner.steamgames.com/doc/marketing/upcoming_events ·
  https://partner.steamgames.com/doc/marketing/upcoming_events/nextfest/june_2027
- Build review duration isn't published; the onboarding page gives "1-5 days" for a first review.
