/**
 * The Continue button's label: the engine composes it in English (career.ts dashboard `continueLabel`, matched verbatim by beatGates), so the renderer maps each known shape to a key with its slots.
 *
 * Unknown shapes pass through unchanged — English beats a broken label. Slice 2
 * can retire this by having the engine also emit `{ key, vars }` additively.
 */
import { fmtDayMonth, getLanguage, t, type MessageKey } from './index'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

type Rule = [RegExp, MessageKey, (m: RegExpExecArray) => Record<string, string>]

const RULES: Rule[] = [
  [/^Continue$/, 'continue.plain', () => ({})],
  [/^Continue — break camp$/, 'continue.breakCamp', () => ({})],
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
  [/^Continue to the entry draft$/, 'continue.entryDraft', () => ({})],
  [/^Continue — open free agency$/, 'continue.openFa', () => ({})],
  [/^Continue — re-signing window, day (\d+)$/, 'continue.resignDay', (m) => ({ day: m[1]! })],
  [/^Continue — free agency day (\d+)$/, 'continue.faDay', (m) => ({ day: m[1]! })],
  [/^Name your captain to start the season$/, 'continue.nameCaptain', () => ({})],
  [/^Continue — start the new season$/, 'continue.newSeason', () => ({})],
  [
    /^Continue to (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})$/,
    'continue.toDate',
    (m) => ({ date: fmtDayMonth(MONTHS.indexOf(m[1]!) + 1, Number(m[2])) }),
  ],
]

/** The engine's English Continue label, in the active language. */
export function localizeContinueLabel(label: string | null | undefined): string {
  if (!label) return t('continue.plain')
  if (getLanguage() === 'en') return label
  for (const [re, key, vars] of RULES) {
    const m = re.exec(label)
    if (m) return t(key, vars(m))
  }
  return label
}
