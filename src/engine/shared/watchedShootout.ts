/** Resolve before staging. Only this loop draws from the match generator. */
import type { Player, ShootoutTry } from '@domain'
import type { TeamSim } from '../full/fullSim'
import { LEAGUE_AVG } from '../full/types'
import type { Rng } from './rng'
import { shootoutGoalChance, shootoutOrder, shootoutSkill } from './shootout'

const ROUNDS = 3 // IIHF five-round format would select its opening count here.

export function benchOrder(s: TeamSim): Player[] {
  const { forwards, defensePairs } = s.team.lines
  const ranked = (ids: Player['id'][]) => shootoutOrder(ids.map(id => s.resolve(id)))
  const dressed = new Map([...ranked(forwards.flat()), ...ranked(defensePairs.flat())].map(p => [p.id, p]))
  const ids = new Set([...(s.team.shootoutOrder ?? []), ...dressed.keys()])
  return [...ids].flatMap(id => dressed.has(id) ? [dressed.get(id)!] : [])
}

export function netminder(s: TeamSim): Player {
  return s.unit?.goalie.player ?? s.resolve(s.team.lines.goalies[0])
}

export interface Attempt {
  round: number
  side: ShootoutTry['side']
  shooter: Player
  goalie: Player
  made: boolean
}

export function resolveTries(rng: Rng, home: TeamSim, away: TeamSim) {
  const orders = [benchOrder(home), benchOrder(away)]
  // The legacy draw schedule wraps forwards even in round 13. Keep those
  // probability slots for default games, while the actual bench keeps rotating.
  // An explicit GM selection opts into pricing the selected shooters instead.
  const odds = [home, away].map((s, i) => {
    const order = orders[i]!
    if (s.team.shootoutOrder?.some(id => order.some(p => p.id === id))) return order
    return shootoutOrder(s.team.lines.forwards.flat().map(id => s.resolve(id)))
  })
  const defenders = [netminder(away), netminder(home)]
  const tries: Attempt[] = []
  let margin = 0
  for (let round = 1; ; round++) {
    for (const i of [0, 1]) {
      const order = orders[i]!
      const shooter = order[(round - 1) % order.length]!
      const goalie = defenders[i]!
      const slots = odds[i]!
      const skill = shootoutSkill(slots[(round - 1) % slots.length]!.composites)
      const made = rng.chance(shootoutGoalChance(skill, goalie.composites.goaltending, LEAGUE_AVG))
      tries.push({ round, side: i ? 'away' : 'home', shooter, goalie, made })
      if (made) margin += i ? -1 : 1
      const left = Math.max(0, ROUNDS - round)
      if (margin > left + (i ? 0 : 1) || margin < -left) {
        // The old loop consumed all six even after a clinch.
        for (let j = tries.length; j < 2 * ROUNDS; j++) rng.next()
        return { tries, winner: margin > 0 ? home : away }
      }
    }
  }
}
