import { describe, expect, it } from 'vitest'
import { generateLeague, DEFAULT_TACTICS } from '@data/generate'
import type { Player, Team } from '@domain'
import { fullSimGame } from '@engine/full/fullSim'
import { quickSimGame } from '@engine/quick/quickSim'
import type { GameOutcome } from '@engine/shared/outcome'
import { overtimeFormat } from '@engine/shared/rules'
import { intlFixtureRules, runNationsCup, runOlympics, runWorldJuniors, selectSquads, seniorEventFor } from './international'

const NATIONS = ['Canada', 'United States', 'Sweden', 'Finland', 'Russia', 'Czechia', 'Slovakia', 'Switzerland', 'Germany', 'Latvia', 'Denmark', 'Norway']

function world(): { players: Map<Player['id'], Player> } {
  const data = generateLeague({ seed: 11 })
  // Spread the generated league's players over twelve nations.
  let i = 0
  for (const p of data.players.values()) { p.nationality = NATIONS[i++ % NATIONS.length]; p.injuryStatus = null }
  return { players: data.players }
}

describe('international tournaments', () => {
  it('schedules the Olympics in 2026/2030 seasons and the Nations Cup between', () => {
    expect(seniorEventFor(2025)).toBe('olympics')
    expect(seniorEventFor(2027)).toBe('nationsCup')
    expect(seniorEventFor(2026)).toBeNull()
    expect(seniorEventFor(2029)).toBe('olympics')
  })

  it('plays the World Juniors format to a full medal table', () => {
    const { players } = world()
    const squads = selectSquads({ pool: players.values(), players, fieldSize: 10, tactics: DEFAULT_TACTICS, tag: 't' })
    expect(squads.length).toBeGreaterThanOrEqual(8)
    const r = runWorldJuniors({ squads, players, year: 2025, seed: 5 })!
    expect(r.record.gold).toBeTruthy()
    expect(new Set([r.record.gold, r.record.silver, r.record.bronze]).size).toBe(3)
    expect(r.record.standings).toHaveLength(squads.length)
    expect(r.record.allStars.length).toBeGreaterThanOrEqual(5)
    expect(r.record.topScorer).not.toBeNull()
    // every roster player's line is recorded; no double-counted games (≤ 7 games)
    for (const l of r.lines) expect(l.gp).toBeLessThanOrEqual(7)
  })

  it('the best man of every nation is on a line, never lost in the net', () => {
    const { players } = world()
    for (const sq of selectSquads({ pool: players.values(), players, fieldSize: 12, tactics: DEFAULT_TACTICS, tag: 't' })) {
      const { roster, lines } = sq.team
      expect(lines.goalies.every((id) => players.get(id)?.position === 'G'), sq.nation).toBe(true)
      expect([...lines.forwards.flat(), ...lines.defensePairs.flat(), ...lines.goalies], sq.nation).toContain(roster[0])
    }
  })

  it('is deterministic for a seed', () => {
    const a = world(); const b = world()
    const sa = selectSquads({ pool: a.players.values(), players: a.players, fieldSize: 12, tactics: DEFAULT_TACTICS, tag: 't' })
    const sb = selectSquads({ pool: b.players.values(), players: b.players, fieldSize: 12, tactics: DEFAULT_TACTICS, tag: 't' })
    expect(runOlympics({ squads: sa, players: a.players, year: 2025, seed: 9 })!.record.standings)
      .toEqual(runOlympics({ squads: sb, players: b.players, year: 2025, seed: 9 })!.record.standings)
  })

  it('Nations Cup: four nations, a final, no bronze', () => {
    const { players } = world()
    const squads = selectSquads({ pool: players.values(), players, fieldSize: 4, tactics: DEFAULT_TACTICS, tag: 'n' })
    const r = runNationsCup({ squads, players, year: 2027, seed: 3 })!
    expect(r.record.standings).toHaveLength(4)
    expect(r.record.bronze).toBeNull()
    expect(r.record.finalLine).toContain(r.record.gold!)
  })
})

describe('IIHF overtime by stage', () => {
  it('group games go 5 minutes, knockout games 10, both to a shootout; the final is played until a goal', () => {
    expect(overtimeFormat(intlFixtureRules({ stage: 'group' }))).toEqual({ seconds: 300, skaters: 3, shootout: true })
    for (const stage of ['qual', 'qf', 'sf', 'bronze'] as const) {
      expect(overtimeFormat(intlFixtureRules({ stage }))).toEqual({ seconds: 600, skaters: 3, shootout: true })
    }
    expect(overtimeFormat(intlFixtureRules({ stage: 'final' }))).toEqual({ seconds: 1200, skaters: 3, shootout: false })
    expect(overtimeFormat('playoff')).toEqual({ seconds: 1200, skaters: 5, shootout: false })
  })

  it('both engines play it', () => {
    const data = generateLeague({ seed: 11 })
    const [home, away] = data.league.teams.slice(0, 2).map((id) => data.teams.get(id)!) as [Team, Team]
    const resolve = (id: Player['id']): Player => data.players.get(id)!
    const endOf = (r: GameOutcome): number => Math.max(...r.stream.filter((e) => e.type === 'periodEnd' && e.period === 4).map((e) => e.t))
    const engines: Array<[typeof quickSimGame | typeof fullSimGame, number]> = [[quickSimGame, 400], [fullSimGame, 60]]
    for (const [play, games] of engines) {
      let lateGoals = 0, shootouts = 0
      for (let seed = 1; seed <= games && (lateGoals === 0 || shootouts === 0); seed++) {
        const r = play(home, away, resolve, { seed, rules: 'iihfKnockout' })
        if (r.decidedBy === 'regulation') continue
        if (r.decidedBy === 'shootout') { shootouts++; expect(endOf(r)).toBe(600) } else {
          expect(endOf(r)).toBeLessThanOrEqual(600)
          lateGoals++
        }
      }
      expect(lateGoals).toBeGreaterThan(0)
      for (let seed = 1; seed <= games / 4; seed++) expect(play(home, away, resolve, { seed, rules: 'iihfFinal' }).decidedBy).not.toBe('shootout')
    }
  })
})
