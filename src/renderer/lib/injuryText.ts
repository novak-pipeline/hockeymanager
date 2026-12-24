/** How long a hurt man is out, in the app's language: "day-to-day", "about ten days", "out three to four weeks". Never a count of games (see engine/story/injuryTime.ts). */
import { DAY_TO_DAY_MAX, injurySpan } from '@engine/story/injuryTime'
import { t } from '../i18n'

/** The clock's days when the view gives them; an older view's raw clock otherwise. */
type Clock = { gamesRemaining: number; days?: number | undefined }
const daysOf = (i: Clock): number => i.days ?? i.gamesRemaining

/** "day-to-day" / "about ten days": for a chip or a table cell. */
export function injuryTimeText(i: Clock): string {
  return daysOf(i) <= DAY_TO_DAY_MAX ? t('injury.dayToDay') : t(`injury.time.${injurySpan(daysOf(i))}`)
}

/** "day-to-day" / "out about ten days": where the line has to say he is out. */
export function injuryOutText(i: Clock): string {
  return daysOf(i) <= DAY_TO_DAY_MAX ? t('injury.dayToDay') : t('injury.out', { time: injuryTimeText(i) })
}
