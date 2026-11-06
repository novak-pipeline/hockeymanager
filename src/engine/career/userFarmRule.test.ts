import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
function setup(seed: number): { c: any; farm: any } {
  const data = generateLeague({ seed })
  const c: any = new Career(data, seed, data.league.teams[0]!)
  const farm = c.data.teams.get(c.userTeam.affiliateId)
  return { c, farm }
}

describe('the game fills AHL gaps (owner, 2026-11-05)', () => {
  it('stocks the user farm at camp from the market', () => {
    const { c, farm } = setup(91)
    for (const id of farm.roster) { c.faPool.push(id); delete c.data.players.get(id).rightsTeamId }
    farm.roster = []
    c.stockFarmClubs()
    expect(farm.roster.length).toBeGreaterThan(0)
  })

  it('a call-up is never refused for the farm, and a replacement comes in', () => {
    const { c, farm } = setup(92)
    const ds = farm.roster.filter((id: string) => c.data.players.get(id).position === 'D')
    const minD = (c.constructor as any).ROSTER_MIN_D
    // Leave the farm exactly at its minimum, with spare men on the market.
    for (const id of ds.slice(minD)) { farm.roster = farm.roster.filter((x: string) => x !== id); delete c.data.players.get(id).rightsTeamId; c.data.players.get(id).injuryStatus = null; c.faPool.push(id) }
    // A spare from another club's farm, so the market certainly holds a depth D.
    const other: any = [...c.data.teams.values()].find((t: any) => t.tier === 'ahl' && t !== farm && t.roster.some((id: string) => c.data.players.get(id)?.position === 'D'))
    const spare = other.roster.find((id: string) => c.data.players.get(id)?.position === 'D')
    other.roster = other.roster.filter((x: string) => x !== spare)
    const sp = c.data.players.get(spare)
    delete sp.rightsTeamId; sp.injuryStatus = null; sp.baseOverall = 55; c.faPool.push(spare)
    const man = ds[0]
    while (c.userTeam.roster.length > 22) c.userTeam.roster.pop()
    const before = farm.roster.filter((id: string) => c.data.players.get(id).position === 'D').length
    const res = c.callUp(man)
    expect(res.reason ?? '').not.toMatch(/short of/)
    expect(c.userTeam.roster).toContain(man)
    const after = farm.roster.filter((id: string) => c.data.players.get(id).position === 'D').length
    expect(after).toBeGreaterThanOrEqual(before)
  })
})
