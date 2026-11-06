/**
 * Farm-club depth: every affiliate opens the season able to dress a team.
 *
 * Bodies reach a farm club from two places: prospects turning pro, and the deals
 * it already holds. Neither replaces a farm veteran when his deal runs out, and
 * nothing re-signs him (re-signing is an NHL-side operation). So once prospects
 * stopped arriving automatically, farms ran dry within a few seasons, an NHL club
 * with injuries had nobody to recall, and its lineup filled up with double shifts.
 *
 * A farm club signs its own veterans, like the real ones do. These are one-year,
 * minor-league-only deals below the NHL minimum: they don't reach the cap, don't
 * count against the 50-contract limit, and take nothing from a parent club's
 * budget. Only men the NHL market passed on are eligible.
 */
import type { Player, PlayerId, Team } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { leagueMinSalary } from './contracts'

type Group = 'F' | 'D' | 'G'

/** What a farm club wants on its roster before the season opens: a full lineup. */
export const FARM_TARGETS: Readonly<Record<Group, number>> = { F: 12, D: 6, G: 2 }
/** At or above this rating a man holds out for an NHL deal rather than go to the minors. */
export const FARM_RATING_BAR = 70
/** A minor-league-only deal pays this share of the NHL minimum. */
const FARM_WAGE_SHARE = 0.15

const groupOf = (p: Player): Group => (p.position === 'G' ? 'G' : p.position === 'D' ? 'D' : 'F')

function countGroup(team: Team, players: Map<PlayerId, Player>, group: Group): number {
  return team.roster.reduce((n, id) => {
    const p = players.get(id)
    return p && groupOf(p) === group ? n + 1 : n
  }, 0)
}

/**
 * Top up each farm from the unsigned pool. The thinnest farm picks first and the
 * best man left goes to it, so no one club sweeps the market. Deterministic: the
 * order depends only on rosters, ratings and ids.
 *
 * `pool` is the candidate list; the caller excludes anyone it has a claim on.
 * `seasonYear` is the season about to open; the deal expires when it ends.
 */
export function stockFarms(args: {
  farms: Team[]
  players: Map<PlayerId, Player>
  pool: PlayerId[]
  seasonYear: number
  /** What to fill to, when not a full lineup (a replacement for a man going up). */
  targets?: Readonly<Record<Group, number>>
}): Array<{ teamId: Team['id']; playerId: PlayerId }> {
  const { farms, players, pool, seasonYear } = args
  const targets = args.targets ?? FARM_TARGETS
  const signed: Array<{ teamId: Team['id']; playerId: PlayerId }> = []
  const salary = Math.round(leagueMinSalary() * FARM_WAGE_SHARE)

  for (const group of ['G', 'D', 'F'] as const) {
    const candidates = pool
      .map((id) => players.get(id))
      .filter((p): p is Player =>
        !!p && p.retiredYear === undefined && p.injuryStatus === null && groupOf(p) === group && ratedOverall(p) < FARM_RATING_BAR)
      .sort((a, b) => ratedOverall(b) - ratedOverall(a) || (a.id < b.id ? -1 : 1))

    for (const player of candidates) {
      const thinnest = farms
        .map((team) => ({ team, have: countGroup(team, players, group) }))
        .filter((f) => f.have < targets[group])
        .sort((a, b) => a.have - b.have || (a.team.id < b.team.id ? -1 : 1))[0]
      if (!thinnest) break
      player.contract = {
        salary,
        minorSalary: salary,
        yearsRemaining: 1,
        expiryYear: seasonYear + 1,
        noTradeClause: false,
        twoWay: true,
      }
      thinnest.team.roster.push(player.id)
      signed.push({ teamId: thinnest.team.id, playerId: player.id })
    }
  }
  return signed
}
