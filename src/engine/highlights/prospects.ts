/**
 * The draft class on tape: goals scored by the public board's top-ranked draft prospects in their own leagues
 * (the junior and European games the world sim plays, src/engine/league/worldSim.ts), kept on the highlights desk
 * from mid-season and shown in the spring: a few Feed posts by @LeagueReels before the draft, and a Tape button
 * beside the prospect on the draft rankings. Like a quick-simmed NHL game, a world game leaves only its sheet and
 * lineups, so the clip is re-created when opened (reenact.ts) and labelled as such.
 *
 * WHEN (fractions of the NHL regular season, as draftRankPhase reads them): goals are logged from the mid-season
 * board on (0.35) and posts run from PROSPECT_POST_FROM (0.6, about when the junior leagues reach their last month)
 * through the playoffs: one every PROSPECT_POST_EVERY days, at most PROSPECT_POSTS_PER_SPRING, each prospect once,
 * best-ranked first.
 */
import type { GameEvent, GameStream } from '@domain'
import type { HighlightMoment } from './moments'

export const PROSPECT_BOARD_SIZE = 32
export const PROSPECT_POST_FROM = 0.6
export const PROSPECT_POST_EVERY = 3
export const PROSPECT_POSTS_PER_SPRING = 8

export interface ProspectGameContext {
  gameKey: string
  year: number
  day: number
  homeTeamId: string
  awayTeamId: string
  homeGoals: number
  awayGoals: number
  decidedBy: 'regulation' | 'overtime' | 'shootout'
  league: string
  draftYear: number
  isHomePlayer(id: string): boolean
  /** Public board rank, or undefined for a man off the top of the board. */
  rankOf(id: string): number | undefined
}

/**
 * One moment per ranked prospect per game: his first goal of the night (empty-netters skipped, they have no honest
 * tape). The moment's score is 100 minus his rank, so the board's best come first.
 */
export function prospectGoals(stream: GameStream, c: ProspectGameContext): HighlightMoment[] {
  const out: HighlightMoment[] = []
  const seen = new Set<string>()
  let home = 0
  let away = 0
  let n = 0
  const final = { home: c.homeGoals, away: c.awayGoals, overtime: c.decidedBy !== 'regulation', shootout: c.decidedBy === 'shootout' }
  for (const e of stream as GameEvent[]) {
    if (e.type !== 'goal') continue
    const scorer = e.scorer as string
    const homeSide = c.isHomePlayer(scorer)
    if (homeSide) home++
    else away++
    n++
    if (e.strength === 'en' || e.period > 4 || seen.has(scorer)) continue
    const rank = c.rankOf(scorer)
    if (rank === undefined) continue
    seen.add(scorer)
    out.push({
      id: `${c.gameKey}#p${n}`,
      gameKey: c.gameKey,
      year: c.year,
      day: c.day,
      playoff: false,
      kind: 'prospectGoal',
      score: 100 - rank,
      period: e.period,
      t: e.t,
      homeTeamId: c.homeTeamId,
      awayTeamId: c.awayTeamId,
      homeSide,
      playerId: scorer,
      ...(e.assists.length ? { assists: e.assists.map((a) => a as string) } : {}),
      strength: e.strength,
      scoreAfter: { home, away },
      final,
      rank,
      league: c.league,
      draftYear: c.draftYear,
      tape: 'reenact',
    })
  }
  return out
}

/** The next prospect to show: best-ranked (by today's board) not yet posted this spring; his latest goal. */
export function nextProspectPost(
  moments: readonly HighlightMoment[],
  year: number,
  posted: readonly string[],
  rankOf: (id: string) => number | undefined,
): HighlightMoment | null {
  const done = new Set(posted)
  let best: HighlightMoment | null = null
  let bestRank = Infinity
  for (const m of moments) {
    if (m.year !== year || done.has(`${year}:${m.playerId}`)) continue
    const r = rankOf(m.playerId)
    if (r === undefined) continue
    if (r < bestRank || (r === bestRank && best && (m.day > best.day || (m.day === best.day && m.id > best.id)))) {
      best = m
      bestRank = r
    }
  }
  return best
}
