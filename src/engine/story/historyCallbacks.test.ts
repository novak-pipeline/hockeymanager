/**
 * History callbacks (STORY-ALIVE pillar 3): the homegrown captain and "where
 * are they now" for the men who left. Both must be true to the records and
 * silent when the records don't support them.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from '@engine/career/career'
import { recordAcquisition } from './chronicle'

/* eslint-disable @typescript-eslint/no-explicit-any */
function fresh(seed: number): Record<string, any> {
  const data = generateLeague({ seed })
  return new Career(data, seed, data.league.teams[0]!) as unknown as Record<string, any>
}
const line = (season: number, teamId: string, gp: number) => ({
  season, teamId, gamesPlayed: gp, ev: { goals: 0, assists: 0, shots: 0, timeOnIce: 0 },
  pp: { goals: 0, assists: 0, shots: 0, timeOnIce: 0 }, pk: { goals: 0, assists: 0, shots: 0, timeOnIce: 0 },
  plusMinus: 0, penaltyMinutes: 0, saves: 0, shotsAgainst: 0, goalsAgainst: 0, shutouts: 0,
})

describe('history callbacks', () => {
  it('a captain who came up with the club is told so; a man who played elsewhere is not', () => {
    const c = fresh(71)
    const uid = c.userTeamId as string
    const skaters = c.userTeam.roster.map((id: any) => c.data.players.get(id)).filter((p: any) => p.position !== 'G')
    const home = skaters[0]
    home.stats = [line(c.year - 3, uid, 70), line(c.year - 2, uid, 80), line(c.year - 1, uid, 82)]
    const total = 70 + 80 + 82
    c.setCaptain(home.id as string)
    const news = c.news[0]
    expect(news.headline).toMatch(/captain/i)
    expect(news.body).toMatch(new RegExp(`${total}|${c.year - 3}`))

    const traveller = skaters[1]
    traveller.stats = [line(c.year - 2, 'elsewhere', 60), line(c.year - 1, uid, 82)]
    c.setCaptain(traveller.id as string)
    const plain = c.news[0]
    expect(plain.body).not.toMatch(/every one|all here|broke in here|has not worn another/i)
  })

  it('where are they now names a man who left and played a season elsewhere, with his real line', () => {
    const c = fresh(72)
    const uid = c.userTeamId as string
    const other = c.data.teams.get(c.data.league.teams[3])
    const pid = other.roster.find((id: any) => c.data.players.get(id).position !== 'G')
    const p = c.data.players.get(pid)
    recordAcquisition(c.chronicle, { playerId: pid as string, teamId: uid, year: c.year - 3, via: 'signing' })
    recordAcquisition(c.chronicle, { playerId: pid as string, teamId: other.id as string, year: c.year - 1, via: 'trade', fromTeamId: uid })
    c.gp.set(pid, 64)
    c.totals.set(pid, { playerId: pid, goals: 21, assists: 19, shots: 150, penaltyMinutes: 10, toi: 0 })
    const before = c.news.length
    c.writeWhereAreTheyNow()
    const item = c.news.slice(0, c.news.length - before).find((n: any) => n.body.includes(p.name))
    expect(item, 'the man who left should be named').toBeDefined()
    expect(item.body).toContain('21 goals and 40 points in 64 games')
    expect(item.body).toContain(other.name)

    // Too few games: nothing to say.
    c.gp.set(pid, 12)
    const n2 = c.news.length
    c.writeWhereAreTheyNow()
    expect(c.news.slice(0, c.news.length - n2).some((n: any) => n.body.includes(p.name))).toBe(false)
  })
})
