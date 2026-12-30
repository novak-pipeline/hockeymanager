import { describe, expect, it } from 'vitest'
import { Rng } from '@engine/shared/rng'
import { findWorldJob, inNation, WORLD_JOB_POOL, worldNeed, type WorldLeague } from './retireeWorld'
import { secondRating, seasonsToward, type SecondJob } from './retireeCareer'

const L = (id: string, nation: string, strength: number): WorldLeague => ({ id, nation, strength, teamIds: Array.from({ length: 12 }, (_, i) => `${id}${i}`) })
const leagues = [L('se', 'Sweden', 0.57), L('ru', 'Russia', 0.78), L('ca', 'Canada', 0.3), L('us', 'United States', 0.2), L('cz', 'Czechia', 0.5), L('sej', 'Sweden', 0.15)]
const look = (nationality: string, rating: number, above?: number, taken = new Set<string>()) => Array.from({ length: 400 }, (_, i) => findWorldJob({
  playerId: `m${i}`, nationality, track: 'coach', ratingIn: (r: SecondJob) => rating - (r === 'headCoach' ? 3 : 0), leagues, taken, rng: new Rng(i + 1), ...(above !== undefined ? { above } : {}),
}))

describe('a first job abroad', () => {
  it('is near home for most, and never in a league that asks for more than he has', () => {
    const swedes = look('Sweden', 58)
    expect(swedes.filter((j) => j?.nation === 'Sweden').length).toBeGreaterThan(200)
    expect(new Set(swedes.map((j) => j?.nation)).size).toBeGreaterThan(2)
    for (const j of look('Russia', 47)) if (j) expect(worldNeed(leagues.find((l) => l.id === j.leagueId)!.strength, j.role)).toBeLessThanOrEqual(47)
    expect(look('Canada', 50).filter((j) => j?.nation === 'Canada' || j?.nation === 'United States').length).toBeGreaterThan(280)
    expect(look('Canada', 40).every((j) => j === null)).toBe(true)
  })
  it('only moves for a better one, and two men never share a chair', () => {
    for (const j of look('Sweden', 64, 50)) if (j) expect(worldNeed(leagues.find((l) => l.id === j.leagueId)!.strength, j.role)).toBeGreaterThan(50)
    const full = new Set(leagues.flatMap((l) => l.teamIds.flatMap((t) => [`${t}|headCoach`, `${t}|assistantCoach`])))
    expect(look('Sweden', 64, undefined, full).every((j) => j === null)).toBe(true)
  })
  it('teaches him, a little slower than a job here', () => {
    const at = (world?: true) => seasonsToward([{ role: 'assistantCoach', teamId: 'x', from: 2030, ...(world ? { world } : {}) }], 2035, 'assistantCoach')
    expect(at(true)).toBeCloseTo(at() * 0.8)
  })
  it('a few are good at it from the first day', () => {
    const r = Array.from({ length: 1200 }, (_, i) => secondRating(`p${i}`, 'assistantCoach', 0.5, 0))
    const early = r.filter((x) => x >= 58).length
    expect(early).toBeGreaterThan(50)
    expect(early).toBeLessThan(160)
  })
  it('has three lines for every case', () => {
    for (const ours of [true, false]) for (const first of [true, false]) expect(WORLD_JOB_POOL.filter((v) => v.conditions?.ours === ours && v.conditions?.first === first)).toHaveLength(3)
    expect(inNation('United States')).toBe('the United States')
  })
})
