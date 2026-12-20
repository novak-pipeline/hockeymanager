import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
/** A farm-club man: on the market, but not in league.players (owner, 2026-11-05: Murashov). */
function farmManOnMarket(seed: number): { c: any; id: string } {
  const data = generateLeague({ seed })
  const c: any = new Career(data, seed, data.league.teams[0]!)
  const farm = c.data.teams.get(c.userTeam.affiliateId)
  const id = farm.roster[0] as string
  farm.roster = farm.roster.filter((x: string) => x !== id)
  c.data.league.players = c.data.league.players.filter((x: string) => x !== id)
  delete c.data.players.get(id).rightsTeamId
  c.faPool.push(id)
  return { c, id }
}

describe('the free-agent market survives a save and load', () => {
  it('keeps a farm-club man on the market', () => {
    const { c, id } = farmManOnMarket(61)
    const back: any = (Career as any).fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-01-01'))))
    expect(back.faPool.map(String)).toContain(id)
    expect(back.negotiationKindFor(id)).toBe('freeAgent')
  })

  it('an old save with no saved market recovers him from this summer\'s class', () => {
    const { c, id } = farmManOnMarket(62)
    c.phase = 'offseason'
    c.offseason = { year: c.year, stage: 'freeAgency', draft: null, faDay: 0, resignDay: 0, faClassOrder: [id] }
    const snap = JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-01-01')))
    delete snap.faPool
    const back: any = (Career as any).fromSnapshot(snap)
    expect(back.faPool.map(String)).toContain(id)
  })
})
