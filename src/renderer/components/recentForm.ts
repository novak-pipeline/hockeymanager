/**
 * Recent Form read for the player profile: which number to chart per game,
 * the season reference line, and a hot / cold / steady call that is true to
 * the games on the chart. Pure, so the call is testable.
 */
import type { PlayerGameLogEntry } from '../../engine/career/views'

export type FormTrend = 'hot' | 'cold' | 'steady'

export interface FormPoint {
  game: PlayerGameLogEntry
  /** Charted value: match rating (skaters) or save% (goalies). */
  value: number
  /** Rolling 3-game mean of `value` ending at this game. */
  rolling: number
}

export interface FormRead {
  points: FormPoint[]
  /** Season reference (season Avr or season SV%), if known. */
  reference: number | undefined
  trend: FormTrend
  /** One plain line backing the call, e.g. "5 pts in his last 5". */
  line: string
}

/** Fewest charted games before the card shows at all. */
export const FORM_MIN_GAMES = 3
const LAST_N = 5
/** Skater: last-5 Avr this far off the season Avr is a real swing. */
const RATING_SWING = 0.35
/** Goalie: last-5 SV% this far off his season SV%. */
const SVPCT_SWING = 0.012

export function svPctText(v: number): string {
  if (v >= 1) return '1.000'
  return `.${Math.round(v * 1000).toString().padStart(3, '0')}`
}

export function readRecentForm(
  games: PlayerGameLogEntry[] | undefined,
  isGoalie: boolean,
  seasonRef: number | undefined,
): FormRead | null {
  if (!games) return null
  const charted = isGoalie ? games.filter((g) => g.shotsAgainst > 0) : games.filter((g) => g.toi > 0)
  if (charted.length < FORM_MIN_GAMES) return null
  const values = charted.map((g) => (isGoalie ? g.saves / g.shotsAgainst : g.rating))
  const points: FormPoint[] = charted.map((game, i) => {
    const win = values.slice(Math.max(0, i - 2), i + 1)
    return { game, value: values[i]!, rolling: win.reduce((a, b) => a + b, 0) / win.length }
  })

  const recent = charted.slice(-LAST_N)
  const n = recent.length
  let trend: FormTrend = 'steady'
  let line: string
  if (isGoalie) {
    const sv = recent.reduce((a, g) => a + g.saves, 0)
    const sa = recent.reduce((a, g) => a + g.shotsAgainst, 0)
    const pct = sa > 0 ? sv / sa : 0
    const ref = seasonRef ?? values.reduce((a, b) => a + b, 0) / values.length
    if (pct - ref >= SVPCT_SWING) trend = 'hot'
    else if (ref - pct >= SVPCT_SWING) trend = 'cold'
    const ga = recent.reduce((a, g) => a + g.goalsAgainst, 0)
    line = `${svPctText(pct)} over his last ${n}, ${ga} goal${ga === 1 ? '' : 's'} against`
  } else {
    const avg = recent.reduce((a, g) => a + g.rating, 0) / n
    const ref = seasonRef ?? values.reduce((a, b) => a + b, 0) / values.length
    if (avg - ref >= RATING_SWING) trend = 'hot'
    else if (ref - avg >= RATING_SWING) trend = 'cold'
    const g = recent.reduce((a, x) => a + x.goals, 0)
    const pts = recent.reduce((a, x) => a + x.goals + x.assists, 0)
    const pointsText = pts === 0 ? 'no points' : `${pts} pt${pts === 1 ? '' : 's'}${g > 0 ? ` (${g} G)` : ''}`
    line = `Rated ${avg.toFixed(1)} over his last ${n}, ${pointsText}`
  }
  return { points, reference: seasonRef, trend, line }
}
