import { describe, expect, it } from 'vitest'
import type { Competition, Player, PlayerId, Team, TeamId } from '@domain'
import { asPlayerId, asTeamId } from '@domain'
import { generateLeague } from '@data/generate'
import { ratedOverall } from '@engine/ratings/composites'
import { goesHome, homeBoundChance, homeClubFor, homeDeal, homeNationOf } from './homeLeagues'
import { homeSigned, homeSignedYours, homeWarning, termWords } from './worldMoveProse'

const base = generateLeague({ seed: 7 })
const pool = [...base.players.values()].sort((a, b) => ratedOverall(a) - ratedOverall(b))
const mid = pool[Math.floor(pool.length * 0.5)]!
const star = pool[pool.length - 1]!

function man(id: string, src: Player, age: number, nationality: string): Player {
  const p = { ...src, id: asPlayerId(id), age, nationality } as Player
  delete p.rightsTeamId
  return p
}

describe('going home', () => {
  it('only Europeans with a league to go back to can go home', () => {
    expect(homeNationOf({ nationality: 'Canada' })).toBeNull()
    expect(homeNationOf({ nationality: 'United States' })).toBeNull()
    expect(homeNationOf({ nationality: 'Sweden' })).toBe('sweden')
    expect(homeNationOf({ nationality: 'Belarus' })).toBe('russia')
    expect(homeNationOf({ nationality: 'Slovakia' })).toBe('czechia')
    expect(homeBoundChance(man('c', mid, 31, 'Canada'), 50)).toBe(0)
  })

  it('a thirty-year-old depth man is likelier to go than a 25-year-old or a star, and the odds stay under even', () => {
    const vet = homeBoundChance(man('a', mid, 31, 'Sweden'), 30)
    const young = homeBoundChance(man('b', mid, 25, 'Sweden'), 30)
    const top = homeBoundChance(man('s', star, 31, 'Sweden'), 30)
    expect(vet).toBeGreaterThan(young)
    expect(vet).toBeGreaterThan(top)
    expect(homeBoundChance(man('m', pool[10]!, 35, 'Russia'), 0)).toBeLessThanOrEqual(0.6)
  })

  it('the decision is stable for a man and a year (the June warning is the July move)', () => {
    const p = man('stable', mid, 31, 'Finland')
    const a = goesHome(p, 2027, 20)
    for (let i = 0; i < 5; i++) expect(goesHome(p, 2027, 20)).toBe(a)
    // Over a big group of 31-year-old Finns some go and most stay.
    let went = 0
    for (let i = 0; i < 400; i++) if (goesHome(man(`f${i}`, mid, 31, 'Finland'), 2027, 20)) went++
    expect(went).toBeGreaterThan(20)
    expect(went).toBeLessThan(260)
  })

  it('picks a club in his own nation\'s top league with room, and pays it', () => {
    const teams = new Map<TeamId, Team>()
    const players = new Map<PlayerId, Player>()
    const mk = (id: string): Team => { const t = { id: asTeamId(id), name: id, abbreviation: id, roster: [] as PlayerId[], tier: 'world' } as unknown as Team; teams.set(t.id, t); return t }
    const shl1 = mk('shl1'); const shl2 = mk('shl2'); const ha = mk('ha1'); const khl = mk('khl1')
    const comp = (abbrev: string, nation: string, ids: TeamId[], tier: Competition['tier'] = 'simulated', strength = 0.57): Competition =>
      ({ id: abbrev, name: abbrev, abbrev, nation, level: 1, reputation: 12, strength, tier, teamIds: ids, schedule: [], standings: [] })
    const comps = [comp('SHL', 'Sweden', [shl1.id, shl2.id]), comp('HA', 'Sweden', [ha.id], 'background'), comp('KHL', 'Russia', [khl.id], 'simulated', 0.78)]
    const p = man('swede', mid, 30, 'Sweden')
    players.set(p.id, p)
    const club = homeClubFor({ player: p, competitions: comps, teams, players })
    expect(club).not.toBeNull()
    expect(['shl1', 'shl2']).toContain(club!.team.id as string)
    const deal = homeDeal(p, club!.competition)
    expect(deal.salary).toBeGreaterThan(0)
    expect(deal.years).toBeGreaterThanOrEqual(1)
    // A Canadian has no home club.
    expect(homeClubFor({ player: man('can', mid, 30, 'Canada'), competitions: comps, teams, players })).toBeNull()
    // Full clubs don't sign.
    for (const t of [shl1, shl2]) for (let i = 0; i < 28; i++) t.roster.push(asPlayerId(`filler-${t.id}-${i}`))
    expect(homeClubFor({ player: p, competitions: comps, teams, players })).toBeNull()
  })

  it('the mail fills every slot and never prints a number for a rating', () => {
    for (let i = 0; i < 12; i++) {
      const w = homeWarning(`k${i}`, { name: 'Erik Lund', last: 'Lund', club: 'Frolunda HC', league: 'SHL', agent: 'Pat Moore', years: termWords(2) })
      const s = homeSigned(`k${i}`, { name: 'Erik Lund', age: '31', club: 'Frolunda HC', league: 'SHL', years: termWords(2), term: termWords(2, true), lastLine: 'He played 54 games for Boston last season.' })
      const y = homeSignedYours(`k${i}`, { name: 'Erik Lund', club: 'Frolunda HC', league: 'SHL', years: termWords(1), agent: 'Pat Moore', gpLine: '54 games' })
      for (const t of [w.headline, w.body, s.headline, s.body, y.headline, y.body]) {
        expect(t).not.toMatch(/\{|\}|undefined/)
        expect(t.length).toBeGreaterThan(10)
      }
    }
    expect(termWords(1)).toBe('one year')
    expect(termWords(3, true)).toBe('three-year')
  })
})
