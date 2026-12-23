/** A retirement is told once, with the man's whole career, and never claims what the record does not hold. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '../../data/generate'
import { retirementStory } from '../story/records'
import { Career } from './career'

const base = { playerId: 'p1', name: 'Jordan Hale', age: 39, goalie: false, seasons: 20, games: 1571, goals: 906, assists: 734, wins: 0, shutouts: 0, cups: 0, awards: [] }

describe('retirementStory', () => {
  it('says what is known and nothing about what is not', () => {
    for (let i = 0; i < 20; i++) {
      const s = retirementStory({ ...base, playerId: `p${i}` })
      expect(s.body).toMatch(/1,571 games, 906 goals and 1,640 points/)
      expect(s.body).not.toMatch(/championship|traded|clubs|undefined|\{/i)
      expect(s.headline).not.toMatch(/\{|undefined/)
    }
  })
  it('counts cups, clubs and trades when it has them, and knows a goalie', () => {
    const s = retirementStory({ ...base, goalie: true, wins: 401, shutouts: 1, cups: 2, clubs: ['STL', 'BOS'], trades: 1, draft: { year: 2006, club: 'STL', overall: 22 }, awards: ['Best Goaltender'] })
    expect(s.body).toMatch(/401 wins and 1 shutout\b/)
    expect(s.body).toContain('STL drafted him in 2006, 22nd overall.')
    expect(s.body).toContain('He played for 2 clubs: STL, BOS.')
    expect(s.body).toContain('He was traded once.')
    expect(s.body).toContain('He won 2 championships.')
  })
})

describe('a summer of retirements', () => {
  it('posts each man once, with totals that include the season just played', () => {
    const data = generateLeague({ seed: 11, teamCount: 8 })
    const career = new Career(data, 11, data.league.teams[0]!)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = career as any
    const line = (goals: number, assists: number) => ({ goals, assists, shots: goals * 9, toi: 0 })
    // Five men with a great career behind them: both the send-off and the records register want them.
    const vets = data.league.teams.slice(0, 5).map((t) => data.players.get(data.teams.get(t)!.roster.find((id) => data.players.get(id)!.position !== 'G')!)!)
    for (const p of vets) {
      p.age = 46
      p.stats = Array.from({ length: 15 }, (_, i) => ({ season: 2010 + i, league: 'nhl', gamesPlayed: 80, ev: line(30, 40), pp: line(10, 10), pk: line(0, 0), shutouts: 0 })) as never
    }
    for (let g = 0; g < 500 && c.phase !== 'offseason'; g++) if (!career.advanceDay()) break
    // June's posts are held and come out over the month, so play on until all of them are out.
    for (let g = 0; g < 40 && (c.offseason?.summerBeat ?? 0) < 3; g++) career.advance(1)
    const gone = vets.filter((p) => p.retiredYear !== undefined)
    expect(gone.length).toBeGreaterThan(1)
    for (const p of gone) {
      const posts = c.news.filter((n: { playerId?: string; headline: string; body: string }) => n.playerId === p.id && / games\b/.test(n.body) && / (points|assists)\b/.test(n.body))
      expect(posts.map((n: { headline: string }) => n.headline), p.name).toHaveLength(1)
      const tot = c.careerTotalsOf(p.id)
      expect(tot.gamesPlayed).toBeGreaterThan(1200) // fifteen seasons and the one just played
      expect(posts[0].body).toContain(`${tot.gamesPlayed.toLocaleString('en-US')} games`)
      // (one wording gives goals and assists and no season count; any count it gives has this season in it)
      if (/seasons/.test(posts[0].body)) expect(posts[0].body).toMatch(/\b16 seasons/)
      expect(c.news.some((n: { playerId?: string; body: string }) => n.playerId === p.id && /marked him down|ice time is a question/.test(n.body)), p.name).toBe(false)
      expect(posts[0].body).not.toMatch(/undefined|\{/)
    }
  }, 120_000)
})
