# First-season mentor

Owner-approved 2026-12-14. The assistant GM walks a new GM through his first
year: one short, in-character note at the moment each part of the job first
matters, each with a "Show me" link to the screen it is about. Never a wall of
text up front, never a gate.

## Where it lives

| Piece | File |
|---|---|
| Notes, triggers, state, view | `src/engine/career/mentor.ts` |
| Career wiring (facts from the dashboard, save field) | `career.ts` → `startMentor`, `mentorFacts`, `mentorFor`, `setMentorEnabled`, `dismissMentorTip` |
| Protocol (additive) | `startCareer.mentor?`, `setMentorEnabled`, `dismissMentorTip`; `DashboardView.mentor?` |
| The card | `src/renderer/components/MentorCard.tsx` (mounted in the shell, `App.tsx`) |
| New-career choice | `ClubPickerScreen.tsx`, contract step: "First-season mentor: On/Off" (default On) |
| Settings switch | `SettingsScreen.tsx` → Career panel (in-career page only) |
| Tests | `src/engine/career/mentor.test.ts`; prose measured by `src/engine/story/storylines.harness.test.ts` |

## Rules

- **Never blocks play.** The card sits bottom-right beside the game. Continue
  never reads it; the autopilot never sees it. It hides during a watched game,
  the processing overlay and the Office.
- **One at a time.** Notes due on the same day queue; the card shows the first
  with "1 of N". "Got it" files it. "Turn off notes" switches the mentor off.
- **Once per career.** Every note fires at most once. A note whose moment passes
  unread (free agency closes, the deadline passes) is withdrawn quietly.
- **True to the save.** Each note cites real facts: the owner's mandate in his
  words, the deadline's date, cap space, expiring-deal count, roster vs the
  23-man limit, how many waiver claims are on the wire, the playoff format.
- **Saved in the career** (`CareerSnapshot.mentor`, additive). A new career
  takes the GM's choice. An old save without the field loads with the mentor
  **off**: he is past his first season. The switch in Settings turns it on.

## The notes (calendar order)

The takeover summer (calendar year still on the season just played), then the
first season, then the farewell the next summer.

| id | Fires when | Show me |
|---|---|---|
| welcome | the first dashboard of the career | Inbox |
| desk | welcome read | Dashboard |
| board | desk read and a mandate is set | Board room |
| resign | re-signing window | Offseason desk |
| freeAgency | July 1 stage | Free-agent market |
| camp | training camp open | Squad |
| lines | camp has broken, before game 1 (was camp day one until 2026-12-20, docs/FIRST-HOUR.md) | Tactics |
| firstGame | after game 1 | Match Center |
| waivers | first time a claimable player is on the wire | Waiver wire |
| staffMeeting | first staff meeting due | Staff meeting |
| conversations | first conversation waiting on the GM | Inbox |
| storylines | first off-ice storyline live (docs/STORYLINES.md), after conversations | Dashboard |
| trades | game 10, or the first trade offer | Trades |
| deadline | 14 match days before the deadline | Trades |
| playoffs / missedPlayoffs | the playoffs start, in or out | Bracket |
| farewell | the summer after the first season; reading it ends the mentor | — |

Voice: the AGM (skill §3: clipped, practical, a little dry). Two to four
sentences, under 420 characters, tested.

## Measured

`SL_RUN=1 npx vitest run src/engine/story/storylines.harness.test.ts` plays
autopilot careers with the mentor on and records every note the GM reads, in
order, with the writing gates (AI tells, unfilled slots, plural bugs). Reports
land in `docs/autopilot/storylines-<tag>.md`. Numbers for the 2026-12-14 build
are in docs/STORYLINES.md.

## Not done

- No coach-mark spotlight on the sidebar item itself; "Show me" navigates and
  the card stays up beside the screen. The screen-level half is the
  first-encounter hint line (`src/renderer/lib/hints.ts`, docs/FIRST-HOUR.md),
  which points at the control itself.
- Measured 2026-12-14 (4 fictional + 2 NHL-DB careers): every career read all
  16 of its notes (17 distinct across careers: playoffs or missed playoffs) in
  calendar order, 0 writing-gate hits. Real-app screenshots: new-career switch,
  welcome card, "Show me" on the inbox, desk/board/re-signing/July 1 notes,
  the Settings switch.
