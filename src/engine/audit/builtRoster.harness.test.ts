/**
 * BUILT FOR THE SYSTEM (Max, 2026-12-23: "if the team is designed for players that work well in that system, it should
 * work"): one club, three rosters of the same ability, real players from the same league. `built` = for every skater the
 * best fit out of a dozen men of his position and rating, `wrong` = the worst fit, `plain` = the roster as it is.
 * Against the same club playing the two-way system with its own roster. Dev-only.
 *
 *   BUILT_RUN=1 BUILT_ENGINE=quick|agent BUILT_SYSTEMS=lowEventTrap BUILT_ARMS=built,plain,wrong BUILT_GAMES=2000 BUILT_SEED=99 \
 *     npx vitest run src/engine/audit/builtRoster.harness.test.ts --maxWorkers=1
 */
import { describe, it } from 'vitest'
import { appendFileSync } from 'node:fs'
import type { Player, PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { applySystemFit, BUILT_BONUS, lineupBuilt, systemFitRead } from '@engine/league/systemFit'
import type { CoachSystemId } from '@engine/league/coachProfile'
import { quickSimGame } from '@engine/quick/quickSim'
import { overall } from '@engine/ratings/composites'
import { generateLeague } from '@data/generate'
import { applySystem, SYSTEMS } from './counterLab'
import { gdToSeasonPoints, mirrorRink } from './leverLab'

const env = process.env
const GAMES = Number(env.BUILT_GAMES ?? 2000), SEED = Number(env.BUILT_SEED ?? 99), BASE = Number(env.BUILT_BASE ?? 1_300_000), POOL = 12
const NAMES = (env.BUILT_SYSTEMS ? env.BUILT_SYSTEMS.split(',') : [...SYSTEMS]) as CoachSystemId[]
const ARMS = (env.BUILT_ARMS ?? 'built,plain,wrong').split(',')

describe.skipIf(env.BUILT_RUN !== '1')('a roster built for the system', () => {
  it('measures it', () => {
    // BUILT_BONUS=0.08: try another team bonus on the systems under test
    if (env.BUILT_BONUS) for (const s of NAMES) BUILT_BONUS[s] = Number(env.BUILT_BONUS)
    const pool = [...generateLeague({ seed: SEED + 1 }).players.values()].filter((p) => p.position !== 'G')
    const ov = (p: Player): number => overall(p.composites, p.position)
    for (const sys of NAMES) for (const arm of ARMS) {
      const rink = mirrorRink(SEED, 0)
      applySystem(rink, 'a', sys)
      applySystem(rink, 'b', 'structuredTwoWay')
      const used = new Set<string>()
      let fit = 0, n = 0, rating = 0
      for (const id of rink.aRoster) {
        const own = rink.players.get(id as PlayerId)!
        if (own.position === 'G') continue
        let man = own
        if (arm !== 'plain') {
          const like = pool.filter((p) => p.position === own.position && !used.has(p.id as string)).sort((x, y) => Math.abs(ov(x) - ov(own)) - Math.abs(ov(y) - ov(own))).slice(0, POOL)
          const by = like.sort((x, y) => systemFitRead(y, sys)!.specialty - systemFitRead(x, sys)!.specialty)
          man = arm === 'built' ? by[0]! : by[by.length - 1]!
          used.add(man.id as string)
          rink.players.set(id as PlayerId, { ...man, id: id as PlayerId, handedness: own.handedness })
        }
        fit += systemFitRead(man, sys)!.index; rating += ov(man); n++
      }
      const dressed = (t: typeof rink.a): Player[] => [...t.lines.forwards.flat(), ...t.lines.defensePairs.flat()].map((id) => rink.resolve(id))
      const built = lineupBuilt(dressed(rink.a), sys)
      const cache = new Map<string, Player>()
      const resolve = (id: PlayerId): Player => {
        let p = cache.get(id as string)
        if (!p) { const raw = rink.resolve(id); cache.set(id as string, (p = rink.aRoster.has(id as string) ? applySystemFit(raw, raw, sys, built) : applySystemFit(raw, raw, 'structuredTwoWay'))) }
        return p
      }
      const gd: number[] = []
      let sf = 0, sa = 0
      for (let i = 0; i < GAMES; i++) {
        const home = i % 2 === 0
        const sim = env.BUILT_ENGINE === 'agent' ? agentSimGame : quickSimGame
        const o = sim(home ? rink.a : rink.b, home ? rink.b : rink.a, resolve, { seed: BASE + i })
        gd.push(home ? o.homeGoals - o.awayGoals : o.awayGoals - o.homeGoals)
        for (const [id, s] of o.playerStats) if (rink.aRoster.has(id as string)) sf += s.shots; else sa += s.shots
      }
      const m = gd.reduce((a, b) => a + b, 0) / GAMES, sd = Math.sqrt(gd.reduce((a, b) => a + (b - m) ** 2, 0) / (GAMES - 1))
      const line = `${env.BUILT_ENGINE ?? 'quick'} s${SEED} ${sys.padEnd(19)} ${arm.padEnd(6)} fit ${(fit / n).toFixed(2)} built ${built.toFixed(2)} rating ${(rating / n).toFixed(1)}  ${gdToSeasonPoints(m).toFixed(1).padStart(6)} pts ±${gdToSeasonPoints(1.96 * sd / Math.sqrt(GAMES)).toFixed(1)}  n ${GAMES} gd ${m.toFixed(3)}  shots ${(sf / GAMES).toFixed(1)}-${(sa / GAMES).toFixed(1)}\n`
      process.stdout.write(line)
      if (env.BUILT_OUT) appendFileSync(env.BUILT_OUT, line)
    }
  }, 3_600_000)
})
