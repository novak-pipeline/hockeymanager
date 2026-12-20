import { describe, expect, it } from 'vitest'
import type { CareerSeasonRecord, Player, PlayerId, Team, TeamId } from '@domain'
import { asPlayerId, asTeamId } from '@domain'
import { generateLeague } from '@data/generate'
import { ratedOverall } from '@engine/ratings/composites'
import { COLLEGE_FA_BAR, COLLEGE_PER_ORG, collegeFreeAgents, collegeSeasons, collegeSuitor } from './collegeFreeAgency'
import { collegeLost, collegeOpen, collegeSigned } from './worldMoveProse'

const base = generateLeague({ seed: 11 })
const pool = [...base.players.values()].sort((a, b) => ratedOverall(a) - ratedOverall(b))
const at = (q: number): Player => pool[Math.floor((pool.length - 1) * q)]!

const row = (year: number): CareerSeasonRecord => ({
  year, club: 'Boston University', league: 'National Collegiate Athletic Association', gamesPlayed: 36, goals: 10, assists: 14,
  penaltyMinutes: 8, plusMinus: 3, minutes: 0, goalsAgainst: 0, shutouts: 0, wins: 0, losses: 0, otLosses: 0, saves: 0,
})

function student(id: string, src: Player, age: number, seasons: number, drafted = false): Player {
  const p = { ...src, id: asPlayerId(id), age, nhlDrafted: drafted, careerHistory: Array.from({ length: seasons }, (_, i) => row(2027 - i)) } as Player
  delete p.rightsTeamId
  p.contract = { ...p.contract }
  delete p.contract.entryLevel
  return p
}

describe('college free agency', () => {
  it('counts college seasons from the career record', () => {
    expect(collegeSeasons(student('a', at(0.5), 22, 3))).toBe(3)
  })

  it('frees undrafted seniors worth a deal and the juniors good enough to leave; keeps the rest in school', () => {
    const players = new Map<PlayerId, Player>()
    const strong = at(0.95)
    expect(ratedOverall(strong)).toBeGreaterThanOrEqual(COLLEGE_FA_BAR)
    const senior = student('senior', strong, 22, 4)
    const drafted = student('drafted', strong, 22, 4, true)
    const sophomore = student('soph', strong, 20, 2)
    const weakSenior = student('weak', at(0.02), 22, 4)
    const earlyJunior = student('junior', at(0.99), 21, 3)
    for (const p of [senior, drafted, sophomore, weakSenior, earlyJunior]) players.set(p.id, p)
    const program = { id: asTeamId('bu'), name: 'Boston University', abbreviation: 'BU', roster: [...players.keys()], tier: 'world' } as unknown as Team
    const fas = collegeFreeAgents({ programs: [program], players }).map((p) => p.id as string)
    expect(fas).toContain('senior')
    expect(fas).not.toContain('drafted')
    expect(fas).not.toContain('soph')
    if (ratedOverall(weakSenior) < COLLEGE_FA_BAR) expect(fas).not.toContain('weak')
    expect(fas).toContain('junior')
  })

  it('the neediest organisations with room sign, a few per spring at most, the same way every time', () => {
    const players = new Map<PlayerId, Player>()
    const mk = (id: string, n: number, pos: string): Team => {
      const roster: PlayerId[] = []
      for (let i = 0; i < n; i++) { const p = { ...at(0.5), id: asPlayerId(`${id}-${i}`), position: pos } as Player; players.set(p.id, p); roster.push(p.id) }
      return { id: asTeamId(id), name: id, abbreviation: id, roster } as unknown as Team
    }
    const thin = { org: mk('thin', 10, 'D'), farm: mk('thinf', 2, 'D'), room: 3 }
    const deep = { org: mk('deep', 10, 'D'), farm: mk('deepf', 12, 'D'), room: 3 }
    const full = { org: mk('full', 0, 'D'), farm: mk('fullf', 0, 'D'), room: 0 }
    const d = { ...at(0.9), id: asPlayerId('dman'), position: 'D' } as Player
    const signedBy = new Map<TeamId, number>()
    const first = collegeSuitor({ player: d, orgs: [deep, thin, full], players, year: 2027, signedBy })
    expect(first).not.toBeNull()
    expect(first!.org.id).not.toBe(full.org.id)
    expect(collegeSuitor({ player: d, orgs: [deep, thin, full], players, year: 2027, signedBy })!.org.id).toBe(first!.org.id)
    signedBy.set(thin.org.id, COLLEGE_PER_ORG)
    signedBy.set(deep.org.id, COLLEGE_PER_ORG)
    expect(collegeSuitor({ player: d, orgs: [deep, thin, full], players, year: 2027, signedBy })).toBeNull()
  })

  it('the mail fills every slot', () => {
    for (let i = 0; i < 9; i++) {
      const o = collegeOpen(`y${i}`, { count: '23', names: 'Jack Doyle (D, 23, Boston University, 6G 21A in 38 games)', date: 'April 18', agm: 'Kim', champ: 'Denver' })
      const s = collegeSigned(`y${i}`, { count: '18', list: 'Jack Doyle (Boston University) to BOS', rest: '' })
      const l = collegeLost(`y${i}`, { name: 'Jack Doyle', club: 'Boston', agent: 'Pat Moore', farm: 'Providence' })
      for (const t of [o.headline, o.body, s.headline, s.body, l.headline, l.body]) expect(t).not.toMatch(/\{|\}|undefined/)
      expect(s.body.endsWith(' ')).toBe(false)
    }
  })
})
