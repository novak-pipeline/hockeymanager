/**
 * U18 TOURNAMENTS AS SCOUTING STOPS — how a draft-year kid's week at the U18
 * Worlds (April) or the Summer U18 Cup (August) moves the draft board.
 *
 * Real boards do move on these events, but by a few spots, not a round: a
 * point-a-game tournament nudges a prospect, a scoreless one costs him a
 * little, and a season of league production still decides where he goes. So
 * the bump is in the same value-point currency as the production term
 * (draftRankings.productionRankBonus, roughly −16…+32) and the World Juniors
 * stock (up to +8), and it is capped well below both:
 *
 *   one U18 event:   −1 … +5   (the Summer Cup counts 60%)
 *   all U18 events:  −2 … +6   (U18_STOCK_RANGE)
 *
 * Pure: reads finished tournament records.
 */
import type { IntlEventRecord, IntlPlayerLine } from '@domain'

export const U18_STOCK_RANGE = { min: -2, max: 6 } as const
/** The most one event can give or take before the event weight. */
export const U18_EVENT_RANGE = { min: -1, max: 5 } as const

const svPct = (l: IntlPlayerLine): number => ((l.sa ?? 0) > 0 ? (l.sv ?? 0) / (l.sa ?? 1) : 0)

/** One player's tournament grade, before the event weight. */
export function u18LineGrade(l: IntlPlayerLine, honours: { mvp: boolean; allStar: boolean; leader: boolean }): number {
  if (l.gp < 3) return 0
  let grade = 0
  if (l.position === 'G') {
    const sv = svPct(l)
    if (sv >= 0.93) grade = 2
    else if (sv >= 0.915) grade = 1
    else if (sv > 0 && sv < 0.87) grade = -1
  } else {
    const pts = l.g + l.a
    const ppg = pts / l.gp
    if (ppg >= 1.25) grade = 3
    else if (ppg >= 0.9) grade = 2
    else if (ppg >= 0.6) grade = 1
    else if (pts === 0 && l.gp >= 4) grade = -1
  }
  if (honours.leader) grade = Math.max(grade, 2)
  if (honours.allStar) grade = Math.max(grade, 4)
  if (honours.mvp) grade = Math.max(grade, 5)
  return Math.max(U18_EVENT_RANGE.min, Math.min(U18_EVENT_RANGE.max, grade))
}

/** playerId → board bump (value points) from one U18 event. Empty for any
 *  other kind of tournament. */
export function u18StockFromRecord(rec: IntlEventRecord): Map<string, number> {
  const out = new Map<string, number>()
  if (rec.kind !== 'u18Worlds' && rec.kind !== 'u18Summer') return out
  const weight = rec.kind === 'u18Worlds' ? 1 : 0.6
  const allStars = new Set(rec.allStars.map((l) => l.playerId))
  const leaders = new Set(rec.leaders.map((l) => l.playerId))
  for (const l of rec.lines ?? [...rec.leaders, ...rec.allStars]) {
    const g = u18LineGrade(l, { mvp: rec.mvp?.playerId === l.playerId, allStar: allStars.has(l.playerId), leader: leaders.has(l.playerId) })
    if (g !== 0) out.set(l.playerId, Math.round(g * weight * 10) / 10)
  }
  return out
}

/** Sum several events' bumps for one player, inside the overall cap. */
export function combineU18Stock(bumps: number[]): number {
  const sum = bumps.reduce((s, v) => s + v, 0)
  return Math.max(U18_STOCK_RANGE.min, Math.min(U18_STOCK_RANGE.max, Math.round(sum * 10) / 10))
}
