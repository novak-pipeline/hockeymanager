/**
 * Hockey soul on screen (docs/HOCKEY-SOUL.md): a goalie's confidence, a lasting mark and an outdoor game in words, in
 * the player's language.
 */
import type { GoalieMindView, OutdoorView, PlayerMarkView } from '../../engine/career/views'
import { t } from '../i18n'
import { fmtTemp, readUnits } from './units'

export const goalieMindColor = (level: GoalieMindView['level']): string | undefined =>
  level === 'flying' || level === 'sure' ? 'var(--success)' : level === 'rattled' ? 'var(--danger)' : level === 'shaky' ? 'var(--warn)' : undefined

/** ".931", the way a save percentage is written. */
const sv = (x: number): string => x.toFixed(3).replace(/^0/, '')

export function goalieMindWhy(g: GoalieMindView): string {
  return t(`goalieMind.why.${g.why ?? 'none'}` as const, { n: g.nights, sa: g.shotsAgainst, ga: g.goalsAgainst, sv: sv(g.savePct), opp: g.opponent ?? '' })
}

export function markWhy(m: PlayerMarkView): string {
  return t(`marks.why.${m.why}` as const, { opp: m.opponent ?? '', team: m.team, season: m.season, n: m.n ?? 0 })
}

/** "Outdoor game at the ballpark: −6 °C, light snow", or just "Outdoors" while the weather is unknown. */
export function outdoorLine(o: OutdoorView): string {
  if (o.tempC === undefined || o.sky === undefined) return t('outdoor.chip')
  return t(`outdoor.at.${o.venue}` as const, { temp: fmtTemp(o.tempC, readUnits()), sky: t(`outdoor.sky.${o.sky}` as const) })
}
