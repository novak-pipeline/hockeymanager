/**
 * The Continue button's label: the engine composes it in English (career.ts dashboard `continueLabel`, matched verbatim by beatGates), so the renderer maps each known shape to a key with its slots.
 *
 * Unknown shapes pass through unchanged — English beats a broken label. Slice 2
 * can retire this by having the engine also emit `{ key, vars }` additively.
 */
import { fmtDayMonth, getLanguage, t, type MessageKey } from './index'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

type Rule = [RegExp, MessageKey, (m: RegExpExecArray) => Record<string, string>]

/** "9:30 AM" → "9:30", "1:00 PM" → "13:00" (German broadcasts use the 24-hour clock). */
function clock24(m: RegExpExecArray): string {
  const h = Number(m[1]) % 12 + (m[3] === 'PM' ? 12 : 0)
  return `${h}:${m[2]}`
}

const RULES: Rule[] = [
  [/^Continue$/, 'continue.plain', () => ({})],
  [/^Continue — break camp$/, 'continue.breakCamp', () => ({})],
  [/^Continue — answer the counter-offer$/, 'continue.counterOffer', () => ({})],
  [/^Continue — the Blue-Red scrimmages$/, 'continue.blueRed', () => ({})],
  [/^Continue — preseason games, then cut day$/, 'continue.preseasonGames', () => ({})],
  [/^Continue — the first preseason game$/, 'continue.firstPreseason', () => ({})],
  [/^Continue — the second preseason game, then cut day$/, 'continue.secondPreseason', () => ({})],
  [/^Continue — September 14, the eve of camp$/, 'continue.campEve', () => ({})],
  [/^Continue — August 15: college rights on (\d+) unsigned prospects?$/, 'continue.collegeRights', (m) => ({ count: m[1]! })],
  [/^Name your captain before camp opens$/, 'continue.nameCaptainCamp', () => ({})],
  [/^Continue — training camp opens$/, 'continue.campOpens', () => ({})],
  [/^Continue to (\d{1,2}):(\d{2}) (AM|PM)$/, 'continue.toClock', (m) => ({ time: clock24(m) })],
  [/^Continue — tonight in the playoffs$/, 'continue.tonightPlayoffs', () => ({})],
  [/^Continue — development camp scrimmage$/, 'continue.devCampScrimmage', () => ({})],
  [/^Continue — development camp, final reads$/, 'continue.devCampFinal', () => ({})],
  [/^Continue to development camp$/, 'continue.toDevCamp', () => ({})],
  [/^Continue — re-signing window$/, 'continue.resignWindow', () => ({})],
  [/^Continue — RFAs still undecided$/, 'continue.rfasUndecided', () => ({})],
  [/^Continue — the QO deadline passes \((\d+) undecided\)$/, 'continue.qoDeadline', (m) => ({ count: m[1]! })],
  [/^Continue — rights lapse on (\d+) unsigned prospects?$/, 'continue.rightsLapse', (m) => ({ count: m[1]! })],
  [/^Continue — your roster is short$/, 'continue.rosterShort', () => ({})],
  [/^Continue — noon, July 1: the market opens$/, 'continue.marketOpens', () => ({})],
  [/^Continue — arbitration hearing(s?), July (\d+)$/, 'continue.arbitration', (m) => ({ count: m[1] ? '2' : '1', day: m[2]! })],
  [/^Continue to cut day$/, 'continue.cutDay', () => ({})],
  [/^Continue — camp day (\d+)$/, 'continue.campDay', (m) => ({ day: m[1]! })],
  [/^Continue — your lineup is short$/, 'continue.lineupShort', () => ({})],
  [/^Continue to playoffs$/, 'continue.toPlayoffs', () => ({})],
  [/^Continue — sim to the end of the playoffs$/, 'continue.simPlayoffs', () => ({})],
  [/^Continue — next playoff games$/, 'continue.nextPlayoffGames', () => ({})],
  [/^Take a new job to continue$/, 'continue.newJob', () => ({})],
  [/^Go to the entry draft$/, 'continue.goDraft', () => ({})],
  [/^Continue — development camp, day (\d+)$/, 'continue.devCamp', (m) => ({ day: m[1]! })],
  [/^Continue to the draft lottery$/, 'continue.lottery', () => ({})],
  [/^Continue to the combine$/, 'continue.combine', () => ({})],
  [/^Continue to awards night$/, 'continue.awards', () => ({})],
  [/^Continue to draft week$/, 'continue.draftWeek', () => ({})],
  [/^Continue to the entry draft$/, 'continue.entryDraft', () => ({})],
  [/^Continue to the pre-draft war room$/, 'continue.warRoom', () => ({})],
  [/^Continue to set squad roles$/, 'continue.squadRoles', () => ({})],
  [/^Continue — open free agency$/, 'continue.openFa', () => ({})],
  [/^Continue — re-signing window, day (\d+)$/, 'continue.resignDay', (m) => ({ day: m[1]! })],
  [/^Continue — re-signing window, last day$/, 'continue.resignLast', () => ({})],
  [/^Continue — July 1, market day$/, 'continue.marketDay', () => ({})],
  [/^Continue — free agency day (\d+)$/, 'continue.faDay', (m) => ({ day: m[1]! })],
  [/^Name your captain to start the season$/, 'continue.nameCaptain', () => ({})],
  [/^Continue — start the new season$/, 'continue.newSeason', () => ({})],
  [
    /^Continue to (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})$/,
    'continue.toDate',
    (m) => ({ date: fmtDayMonth(MONTHS.indexOf(m[1]!) + 1, Number(m[2])) }),
  ],
]

/** The engine's English Continue label, in the active language. `screen` is the one that is open: the way to the draft is no help in the draft room. */
export function localizeContinueLabel(label: string | null | undefined, screen?: string): string {
  if (!label) return t('continue.plain')
  if (screen === 'draft' && label === 'Go to the entry draft') return t('continue.inDraft')
  if (getLanguage() === 'en') return label
  for (const [re, key, vars] of RULES) {
    const m = re.exec(label)
    if (m) {
      const v = vars(m)
      return t(key, 'count' in v ? { ...v, count: Number(v.count) } : v)
    }
  }
  return label
}
