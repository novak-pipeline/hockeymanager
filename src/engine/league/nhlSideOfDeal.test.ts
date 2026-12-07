/**
 * A man on the big club's roster is on the NHL side of his deal: the league
 * minimum at least, which is what he counts against the cap. Found by the logic
 * audit (logicAudit.harness.test.ts): recalled farm men sat on NHL rosters at
 * $70K-$200K of cap, about a hundred of them a season across the league.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, Team } from '@domain'
import { Career } from '@engine/career/career'
import { capUsedFor, leagueMinSalary, nhlCapHit, onNhlSideOfDeal } from './contracts'

describe('a man on the big club is on the NHL side of his deal', () => {
  it('a farm contract counts the league minimum once he is up, and keeps his minor pay for the way back down', () => {
    const data = generateLeague({ seed: 5 })
    const nhl = data.teams.get(data.league.teams[0]!)!
    const farm = data.teams.get(nhl.affiliateId!)!
    const kid = farm.roster.map((id) => data.players.get(id)!).sort((a, b) => a.contract.salary - b.contract.salary)[0]!
    const minor = kid.contract.salary
    expect(minor).toBeLessThan(leagueMinSalary())
    expect(nhlCapHit(kid)).toBe(leagueMinSalary())
    const before = capUsedFor(nhl, data.players)
    farm.roster = farm.roster.filter((id) => id !== kid.id)
    nhl.roster.push(kid.id)
    expect(onNhlSideOfDeal(kid)).toBe(true)
    expect(kid.contract).toMatchObject({ salary: leagueMinSalary(), minorSalary: minor, twoWay: true })
    expect(capUsedFor(nhl, data.players) - before).toBe(leagueMinSalary())
    // Idempotent, and a man already on NHL money is left alone.
    expect(onNhlSideOfDeal(kid)).toBe(false)
    const vet = nhl.roster.map((id) => data.players.get(id)!).find((p) => p.contract.salary > 2 * leagueMinSalary())!
    const pay = vet.contract.salary
    expect(onNhlSideOfDeal(vet)).toBe(false)
    expect(vet.contract.salary).toBe(pay)
  })

  it('a recall is paid for: the GM needs room for the league minimum, not for the minor-league pay', () => {
    const data = generateLeague({ seed: 61 })
    const c = new Career(data, 61, data.league.teams[0]!)
    const inner = c as any
    const team = inner.userTeam as Team
    const farm = inner.userFarm as Team
    const cheap = farm.roster
      .map((id) => inner.data.players.get(id) as Player)
      .filter((p) => p.position !== 'G' && p.contract.salary < leagueMinSalary())
    expect(cheap.length).toBeGreaterThanOrEqual(1)
    const kid = cheap[0]!
    team.roster = team.roster.slice(0, 21)
    const used = capUsedFor(team, inner.data.players)
    // Room for his old minor-league pay only: refused, with the real number.
    team.finances.salaryCap = used + inner.userDeadCap + kid.contract.salary + 1
    const no = c.callUp(kid.id as string)
    expect(no).toMatchObject({ ok: false })
    expect((no as { reason: string }).reason).toContain(`$${(leagueMinSalary() / 1e6).toFixed(2)}M`)
    team.finances.salaryCap = used + inner.userDeadCap + leagueMinSalary()
    expect(c.callUp(kid.id as string)).toEqual({ ok: true })
    expect(capUsedFor(team, inner.data.players) - used).toBe(leagueMinSalary())
    expect(kid.contract.minorSalary).toBeLessThan(leagueMinSalary())
  })

  it('whoever is on an NHL roster when a game day starts is on NHL money, every club', () => {
    const data = generateLeague({ seed: 61 })
    const c = new Career(data, 61, data.league.teams[0]!)
    const inner = c as any
    // An AI club recalls two farm men the way its own routines do: straight onto the roster.
    const ai = inner.data.teams.get(data.league.teams[4]!) as Team
    const farm = inner.data.teams.get(ai.affiliateId!) as Team
    const up = farm.roster.slice(0, 2)
    farm.roster = farm.roster.slice(2)
    ai.roster.push(...up)
    inner.prepareTeamsForDay()
    const under = [...(inner.data.teams as Map<string, Team>).values()]
      .filter((t) => t.tier !== 'ahl' && t.tier !== 'world')
      .flatMap((t) => t.roster.map((id) => inner.data.players.get(id) as Player))
      .filter((p) => p.contract.salary < leagueMinSalary())
    expect(under).toEqual([])
    expect(ai.finances.capUsed).toBe(capUsedFor(ai, inner.data.players))
  })
})
