/**
 * Season award scoring (pure). The career feeds one line per player who played
 * this season; this picks the six NHL-style trophies and ranks the Hart field.
 *
 * Hart (MVP): value above replacement, on one scale for everyone, in goals.
 *   - A skater is worth the goals he created above what a replacement-level
 *     player would have put up in the same games: goals + 0.5 × assists (an
 *     assist is half a goal's worth of creation), less a replacement rate per
 *     game (forward 0.22, defenceman 0.15 — a 25-point and a 17-point pace).
 *   - A goalie is worth the goals he saved above a replacement goalie on the
 *     shots he faced: (SV% − replacement SV%) × shots against, replacement
 *     being the starters' league rate less .010.
 *   - Voters discount a goalie: a goal saved counts GOALIE_VOTE (0.9) of a goal
 *     created, and he must have a season for the ages to be in the conversation
 *     at all: at least GOALIE_ELITE_MARGIN (.018) above the league's starters
 *     AND at least .925 (GOALIE_ELITE_FLOOR; save rates are calibrated to the
 *     real NHL's). The real Hart goes to a goalie about once a decade (Hasek
 *     1997–98, Theodore 2002, Price 2015, Hellebuyck 2025) though goalies top
 *     every value-above-replacement table. A .922 is a good year, not an MVP year.
 *   - Both sides then carry the team-success factor (0.8 for the worst club
 *     … 1.2 for the best).
 * The constants were set by measurement (src/engine/audit/awardsInjuries
 * .harness.test.ts over 20 seasons): goalie winners ~5–10%, forwards most of
 * the rest, a defenceman rarely.
 *
 * Workload floors are relative to the league's busiest player that season, so
 * they self-calibrate to any schedule length.
 */

import type { Position } from '@domain'

export interface AwardLine {
  id: string
  position: Position
  gp: number
  goals: number
  assists: number
  saves: number
  shotsAgainst: number
  /** His club's standings points (0 for a free agent). */
  teamPoints: number
  /** A genuine first-year pro (Calder eligibility). */
  rookie: boolean
}

export interface AwardWinner {
  award: string
  id: string
  value: string
}

/** Replacement-level goal creation per game (goals + 0.5 × assists). */
const REPLACEMENT_RATE = { F: 0.22, D: 0.15 } as const
/** Replacement goalie: this far below the starters' league save rate. */
const REPLACEMENT_SV_GAP = 0.010
/** A goal saved counts this much of a goal created in the Hart vote. */
export const GOALIE_VOTE = 0.9
/** A goalie has to clear the league's starters by this much to be an MVP candidate… */
export const GOALIE_ELITE_MARGIN = 0.018
/** …and post at least this save rate (shown as .925). */
export const GOALIE_ELITE_FLOOR = 0.9245

const pts = (l: AwardLine): number => l.goals + l.assists
const svPct = (l: AwardLine): number => l.saves / Math.max(1, l.shotsAgainst)

interface Context {
  maxSkaterGp: number
  maxGoalieGp: number
  leagueSv: number
  maxTeamPts: number
}

function context(lines: readonly AwardLine[]): Context {
  let maxSkaterGp = 1
  let maxGoalieGp = 1
  let maxTeamPts = 1
  for (const l of lines) {
    if (l.position === 'G') maxGoalieGp = Math.max(maxGoalieGp, l.gp)
    else maxSkaterGp = Math.max(maxSkaterGp, l.gp)
    maxTeamPts = Math.max(maxTeamPts, l.teamPoints)
  }
  let saves = 0
  let shots = 0
  for (const l of lines) {
    if (l.position === 'G' && l.gp >= 0.5 * maxGoalieGp) {
      saves += l.saves
      shots += l.shotsAgainst
    }
  }
  return { maxSkaterGp, maxGoalieGp, leagueSv: shots > 0 ? saves / shots : 0.9, maxTeamPts }
}

/** One player's Hart score (−Infinity = not a candidate). */
function hartScore(l: AwardLine, c: Context): number {
  const team = 0.8 + 0.4 * (l.teamPoints / c.maxTeamPts)
  if (l.position === 'G') {
    if (l.gp < 0.6 * c.maxGoalieGp) return -Infinity
    const sv = svPct(l)
    if (sv < Math.max(c.leagueSv + GOALIE_ELITE_MARGIN, GOALIE_ELITE_FLOOR)) return -Infinity
    const savedAboveReplacement = (sv - (c.leagueSv - REPLACEMENT_SV_GAP)) * l.shotsAgainst
    return savedAboveReplacement * GOALIE_VOTE * team
  }
  if (l.gp < 0.5 * c.maxSkaterGp) return -Infinity
  const rate = l.position === 'D' ? REPLACEMENT_RATE.D : REPLACEMENT_RATE.F
  const created = l.goals + 0.5 * l.assists - rate * l.gp
  return created * team
}

/** The Hart field, best first: the top `n` candidates with their scores. */
export function hartRanking(lines: readonly AwardLine[], n = 3): Array<{ id: string; position: AwardLine['position']; score: number }> {
  const c = context(lines)
  return lines
    .map((l) => ({ id: l.id, position: l.position, score: hartScore(l, c) }))
    .filter((x) => x.score > -Infinity)
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))
    .slice(0, n)
}

/**
 * The six trophies, in archive order:
 *   Hart (MVP) — value above replacement (above);
 *   Art Ross — points leader among skaters;
 *   Rocket Richard ("Top Goal Scorer") — most goals;
 *   Best Playmaker — most assists (flavour, not a real NHL trophy);
 *   Norris — best defenceman (points among D at a starter's workload);
 *   Calder — rookie of the year (a genuine first-year pro);
 *   Vezina — best save % among true starters.
 */
export function pickSeasonAwards(lines: readonly AwardLine[]): AwardWinner[] {
  const c = context(lines)
  const winners: AwardWinner[] = []
  const pick = (award: string, score: (l: AwardLine) => number, fmt: (l: AwardLine) => string): void => {
    let best: AwardLine | null = null
    let bestVal = -Infinity
    for (const l of lines) {
      const v = score(l)
      if (v > bestVal) {
        bestVal = v
        best = l
      }
    }
    if (best && bestVal > -Infinity) winners.push({ award, id: best.id, value: fmt(best) })
  }
  const svText = (l: AwardLine): string => `.${Math.round(svPct(l) * 1000)}`
  pick('Most Valuable Player', (l) => hartScore(l, c), (l) => (l.position === 'G' ? `${svText(l)} SV%` : `${pts(l)} PTS`))
  pick('Art Ross Trophy', (l) => (l.position === 'G' ? -Infinity : pts(l)), (l) => `${pts(l)} PTS`)
  pick('Top Goal Scorer', (l) => (l.position === 'G' ? -Infinity : l.goals), (l) => `${l.goals} G`)
  pick('Best Playmaker', (l) => (l.position === 'G' ? -Infinity : l.assists), (l) => `${l.assists} A`)
  pick('Best Defenseman', (l) => (l.position === 'D' && l.gp >= 0.5 * c.maxSkaterGp ? pts(l) : -Infinity), (l) => `${pts(l)} PTS`)
  pick('Rookie of the Year', (l) => (l.rookie && l.gp >= 0.3 * c.maxSkaterGp ? pts(l) : -Infinity), (l) => `${pts(l)} PTS`)
  pick('Best Goaltender', (l) => (l.position === 'G' && l.gp >= 0.6 * c.maxGoalieGp ? svPct(l) : -Infinity), svText)
  return winners
}

/** The scoring the Hart used before 2026-12-22 (kept for the audit harness's before/after). */
export function legacyHartWinner(lines: readonly AwardLine[]): string | null {
  const c = context(lines)
  let best: string | null = null
  let bestVal = -Infinity
  for (const l of lines) {
    const team = 0.8 + 0.4 * (l.teamPoints / c.maxTeamPts)
    let v: number
    if (l.position === 'G') v = l.gp < 0.6 * c.maxGoalieGp ? -Infinity : (svPct(l) - c.leagueSv) * l.shotsAgainst * 3.0 * team
    else v = pts(l) * team
    if (v > bestVal) {
      bestVal = v
      best = l.id
    }
  }
  return best
}
