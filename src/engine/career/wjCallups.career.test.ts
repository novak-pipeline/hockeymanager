/**
 * World Juniors call-ups: an NHL club's teenager goes to the tournament only
 * if his club releases him (the GM's call for his own, a simple rule for AI
 * clubs). Away, he misses his club's games; after the final he is back.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import { asPlayerId, asTeamId, type Player } from '@domain'
import { Career } from './career'
import { intlCalendar } from '@engine/world/intlCalendar'
import { computeComposites } from '@engine/ratings/composites'

/* eslint-disable @typescript-eslint/no-explicit-any */
const NATIONS = ['Canada', 'United States', 'Sweden', 'Finland', 'Russia', 'Czechia', 'Slovakia', 'Switzerland', 'Germany', 'Latvia']

function worldData(seed: number): LeagueData {
  const data = generateLeague({ seed })
  let i = 0
  for (const p of data.players.values()) { p.nationality = NATIONS[i++ % NATIONS.length]; p.injuryStatus = null }
  const base = [...data.players.values()]
  const template = data.teams.get(data.league.teams[0]!)!
  NATIONS.forEach((nation, ni) => {
    const roster = Array.from({ length: 26 }, (_, k) => {
      const p: Player = structuredClone(base[(ni * 26 + k) % base.length]!)
      p.id = asPlayerId(`jr-${ni}-${k}`)
      p.name = `${nation.slice(0, 3)} Junior${k}`
      p.age = 17
      p.nationality = nation
      p.position = k < 3 ? 'G' : k < 10 ? 'D' : k % 2 ? 'C' : 'W'
      p.nhlDrafted = false
      data.players.set(p.id, p)
      return p.id
    })
    const tid = asTeamId(`jr-${ni}`)
    data.teams.set(tid, { ...structuredClone(template), id: tid, name: `${nation} Juniors`, abbreviation: `J${ni}`, roster, tier: 'world' })
  })
  return data
}

function boost(p: Player, v: number): void {
  for (const g of [p.ratings.technical, p.ratings.physical, p.ratings.mental]) {
    if (g) for (const k of Object.keys(g)) (g as unknown as Record<string, number>)[k] = v
  }
  p.composites = computeComposites(p.ratings, p.role, p.position)
  delete p.baseOverall
}

function setup(seed: number): { career: Career; c: any; teen: Player; aiStar: Player; aiDepth: Player } {
  const data = worldData(seed)
  const [uid, aid] = [data.league.teams[0]!, data.league.teams[1]!]
  const forward = (tid: typeof uid, rank: 'best' | 'worst'): Player => {
    const fs = data.teams.get(tid)!.roster.map((id) => data.players.get(id)!).filter((p) => p.position === 'C' || p.position === 'W')
    return rank === 'best' ? fs[0]! : fs[fs.length - 1]!
  }
  // His best forward is eighteen and Canadian, the best junior in the country.
  const teen = forward(uid, 'best')
  teen.age = 18; teen.nationality = 'Canada'; boost(teen, 92)
  const aiStar = forward(aid, 'best')
  aiStar.age = 19; aiStar.nationality = 'Sweden'; boost(aiStar, 92)
  const aiDepth = forward(aid, 'worst')
  aiDepth.age = 19; aiDepth.nationality = 'Sweden'; boost(aiDepth, 30)
  const career = new Career(data, seed, uid)
  const c = career as any
  c.data.league.competitions = [{ id: 'jr', name: 'Junior League', abbrev: 'JRL', nation: 'Canada', tier: 'background', standings: [], schedule: [], teamIds: NATIONS.map((_, ni) => asTeamId(`jr-${ni}`)) }]
  return { career, c, teen, aiStar, aiDepth }
}

/** Play match days until `day` has passed (or the regular season ends). */
function playTo(career: Career, c: any, day: number): void {
  for (let guard = 0; guard < 400 && c.currentDay < day && c.phase !== 'playoffs' && c.phase !== 'offseason'; guard++) career.advance(1)
}

describe('World Juniors call-ups', () => {
  it('an AI club releases a depth teenager, never a top-six forward', () => {
    const { c, aiStar, aiDepth } = setup(7101)
    const pool = new Set(c.intlPool('worldJuniors').map((p: Player) => p.id))
    expect(pool.has(aiDepth.id)).toBe(true)
    expect(pool.has(aiStar.id)).toBe(false)
  })

  it('a loaned teenager misses his NHL games during the tournament and is back after it', () => {
    const { career, c, teen } = setup(7102)
    const e = intlCalendar(c.year).find((x) => x.kind === 'worldJuniors')!
    expect(career.getPlayer(teen.id as string).wjRelease?.eligible).toBe(true)
    expect(career.setWjRelease(teen.id as string, 'loan').ok).toBe(true)
    playTo(career, c, e.startDay - 1)
    const gpBefore = c.gp.get(teen.id) ?? 0
    expect(gpBefore).toBeGreaterThan(10)
    // Named, and his federation's mail says he'd already been cleared.
    expect(c.news.some((n: any) => n.playerId === teen.id && /World Juniors team/.test(n.headline))).toBe(true)
    // Through the tournament's last day.
    let away = false
    for (let guard = 0; guard < 60 && c.currentDay < e.finalDay; guard++) {
      career.advance(1)
      if (teen.intlDuty) {
        away = true
        expect(teen.intlDuty.loaned).toBe(true)
        expect(career.getPlayer(teen.id as string).intlDuty?.nation).toBe('Canada')
        const lines = c.userTeam.lines
        expect([...lines.forwards.flat(), ...lines.defensePairs.flat()]).not.toContain(teen.id)
      }
    }
    expect(away).toBe(true)
    const gpAfterWindow = c.gp.get(teen.id) ?? 0
    // The user club played in the window; he did not.
    const clubGames = c.userGamesBetween(e.startDay, e.finalDay)
    expect(clubGames).toBeGreaterThan(0)
    expect(gpAfterWindow).toBe(gpBefore)
    expect(teen.intlDuty).toBeUndefined()
    expect(c.news.some((n: any) => n.playerId === teen.id && /World Juniors/.test(n.headline) && /back|brings home/.test(n.headline))).toBe(true)
    // His tournament games count toward his development.
    expect(c.wjDevGames(teen.id)).toBeGreaterThan(0)
    // Back in the lineup within a few games.
    playTo(career, c, e.finalDay + 10)
    expect(c.gp.get(teen.id) ?? 0).toBeGreaterThan(gpBefore)
  }, 120_000)

  it('kept home, he plays straight through and his country names someone else', () => {
    const { career, c, teen } = setup(7103)
    const e = intlCalendar(c.year).find((x) => x.kind === 'worldJuniors')!
    playTo(career, c, e.selectionDay + 1)
    expect(c.currentDay).toBeGreaterThanOrEqual(e.selectionDay)
    const ask = c.news.find((n: any) => n.playerId === teen.id && /want .* for the World Juniors/.test(n.headline))
    expect(ask).toBeTruthy()
    expect(career.getPlayer(teen.id as string).wjRelease?.named).toBe(true)
    // No answer: he stays.
    playTo(career, c, e.startDay + 1)
    expect(teen.intlDuty).toBeUndefined()
    expect(c.intlLive?.squads.some((s: any) => s.roster.includes(teen.id))).toBe(false)
    expect(c.news.some((n: any) => n.playerId === teen.id && /stays with the club/.test(n.headline))).toBe(true)
  }, 120_000)

  it('the decision survives a save', () => {
    const { career, teen } = setup(7104)
    career.setWjRelease(teen.id as string, 'keep')
    const back = Career.fromSnapshot(career.exportSnapshot('t', '2026-01-01T00:00:00.000Z')) as any
    expect(back.wjDecision(teen.id)).toBe('keep')
  })
})
