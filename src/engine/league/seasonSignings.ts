/**
 * In-season signings by AI clubs: a free agent still without a job once the
 * season starts signs with a club that has an open seat and whose last regular at
 * his position is clearly worse. He costs a rival the same ask the GM is quoted.
 * Without it the men left over from July sat out the whole season.
 */
import type { Player, PlayerId, Team, TeamId } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { askTerms, capSpace, signPlayer, type FaSigning } from './contracts'

type Group = 'F' | 'D' | 'G'
const groupOf = (p: Player): Group => (p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F')
/** The last man at each position who plays most nights: 12 forwards, 6 defencemen, 2 goalies. */
const REGULARS: Record<Group, number> = { F: 12, D: 6, G: 2 }
/** How much better than that man he has to be before a club spends a seat on him. */
export const SIGNING_UPGRADE = 1.5
/** Clubs keep this much room for call-ups after signing. */
export const SIGNING_CUSHION = 750_000
/** One week of it. Best man first; he goes where he improves the lineup most. At most one signing a club a week. */
export function seasonSigningsWeek(args: {
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  freeAgentIds: PlayerId[]
  userTeamId: TeamId
  year: number
  seats: number
  /** Most signings league-wide this week. */
  most: number
}): FaSigning[] {
  const { teams, players, userTeamId, year } = args
  const rostered = new Set<string>()
  for (const t of teams.values()) for (const id of t.roster) rostered.add(id as string)
  const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const pool = args.freeAgentIds
    .map((id) => players.get(id))
    .filter((p): p is Player => !!p && !rostered.has(p.id as string) && p.injuryStatus === null)
    .sort((a, b) => ratedOverall(b) - ratedOverall(a) || byId(a, b))
  const clubs = [...teams.values()]
    .filter((t) => t.id !== userTeamId && t.tier !== 'ahl' && t.tier !== 'world' && t.roster.length < args.seats)
    .sort(byId)
    .map((team) => {
      const line = {} as Record<Group, number>
      for (const g of ['F', 'D', 'G'] as const) {
        const men = team.roster.map((id) => players.get(id)).filter((p): p is Player => !!p && groupOf(p) === g)
          .map(ratedOverall).sort((a, b) => b - a)
        line[g] = men[REGULARS[g] - 1] ?? 0
      }
      return { team, line, room: capSpace(team, players) - SIGNING_CUSHION }
    })
  const signings: FaSigning[] = []
  const done = new Set<string>()
  for (const player of pool) {
    if (signings.length >= args.most) break
    const { salary, years } = askTerms(player, year)
    const ovr = ratedOverall(player)
    let best: (typeof clubs)[number] | null = null
    let bestGain = SIGNING_UPGRADE
    for (const c of clubs) {
      if (done.has(c.team.id as string) || c.room < salary) continue
      const gain = ovr - c.line[groupOf(player)]
      if (gain >= bestGain && (best === null || gain > bestGain)) { best = c; bestGain = gain }
    }
    if (!best) continue
    try {
      signPlayer({ team: best.team, player, salary, years, year, players })
    } catch { continue }
    done.add(best.team.id as string)
    signings.push({ playerId: player.id, teamId: best.team.id, salary, years })
  }
  return signings
}
