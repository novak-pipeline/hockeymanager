/**
 * A new career that starts over the cap (an imported league ships its clubs'
 * real contracts, and some start over the ceiling; the trading audit found
 * one $3.5M over with every offer refused "shed salary first") gets a day-one
 * note from the AGM with the real numbers and options, and can trade money
 * out while it is over.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
function overCapLeague(seed: number, by: number): { data: ReturnType<typeof generateLeague>; tid: any } {
  const data = generateLeague({ seed })
  const tid = data.league.teams[2]!
  const team = data.teams.get(tid)!
  const used = team.roster.reduce((s, id) => s + (data.players.get(id)?.contract.salary ?? 0), 0)
  const top = team.roster.map((id) => data.players.get(id)!).filter((p) => p.position !== 'G').sort((a, b) => b.contract.salary - a.contract.salary)[0] as Player
  top.contract.salary += team.finances.salaryCap - used + by
  top.contract.noTradeClause = false
  return { data, tid }
}

describe('starting over the cap', () => {
  it('the AGM says so on day one, with the real overage and what can be done', () => {
    const { data, tid } = overCapLeague(2051, 2_000_000)
    const career = new Career(data, 2051, tid)
    const c = career as any
    const over = c.userCapUsed() + c.userDeadCap - c.userTeam.finances.salaryCap
    expect(over).toBeGreaterThan(0)
    const notes = c.news.filter((n: any) => /over the cap/.test(n.headline))
    expect(notes.length).toBe(1)
    expect(notes[0].body).toMatch(/Trade money out|Send someone down|injured reserve/)
    expect(notes[0].body).not.toMatch(/%/)
  })

  it('a club under the cap gets no note', () => {
    const data = generateLeague({ seed: 2052 })
    const career = new Career(data, 2052, data.league.teams[2]!) as any
    expect(career.news.some((n: any) => /over the cap/.test(n.headline))).toBe(false)
  })

  it('a summer start re-reads the books: one note, not two', () => {
    const { data, tid } = overCapLeague(2053, 2_000_000)
    const career = new Career(data, 2053, tid)
    career.startAtOffseason()
    const c = career as any
    expect(c.news.filter((n: any) => /over the cap/.test(n.headline)).length).toBeLessThanOrEqual(1)
  })

  it('while over, a deal that takes money off goes through and one that adds money does not', () => {
    const { data, tid } = overCapLeague(2054, 2_000_000)
    const c = new Career(data, 2054, tid) as any
    const mine = (c.userTeam.roster as string[]).map((id) => c.resolve(id)).sort((a: Player, b: Player) => b.contract.salary - a.contract.salary)
    const other = data.league.teams.find((t) => t !== tid)!
    const cheap = (data.teams.get(other)!.roster as string[]).map((id) => c.resolve(id)).sort((a: Player, b: Player) => a.contract.salary - b.contract.salary)[0]
    // A small shed: not enough to get under, still allowed.
    const small = mine.find((p: Player) => p.contract.salary > cheap.contract.salary && p.contract.salary - cheap.contract.salary < 2_000_000) ?? mine[mine.length - 1]
    expect(c.userTradeOverage([cheap.id], [small.id], other)).toBeLessThanOrEqual(0)
    // Adding salary while over is blocked.
    expect(c.userTradeOverage([mine[0].id === cheap.id ? mine[1].id : cheap.id], [], other)).toBeGreaterThan(0)
  })
})
