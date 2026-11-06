import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe('the GM signs for his own farm too (owner rule, 2026-11-05)', () => {
  it('stocks AI farms, leaves the user farm alone and warns him', () => {
    const data = generateLeague({ seed: 91 })
    const c: any = new Career(data, 91, data.league.teams[0]!)
    const farms = data.league.teams.map((id) => c.data.teams.get(id)).map((t: any) => t?.affiliateId && c.data.teams.get(t.affiliateId)).filter(Boolean)
    if (farms.length < 2) throw new Error('needs affiliates')
    const userFarm = c.data.teams.get(c.userTeam.affiliateId)
    const aiFarm = farms.find((f: any) => f !== userFarm)
    for (const f of [userFarm, aiFarm]) {
      for (const id of f.roster) c.faPool.push(id)
      f.roster = []
    }
    for (const id of c.faPool) { const p = c.data.players.get(id); if (p) delete p.rightsTeamId }
    c.stockFarmClubs()
    c.warnThinUserFarm()
    expect(aiFarm.roster.length).toBeGreaterThan(0)
    expect(userFarm.roster.length).toBe(0)
    expect(c.news.some((n: any) => /short of bodies/.test(n.headline))).toBe(true)
  })
})
