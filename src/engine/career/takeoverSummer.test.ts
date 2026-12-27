/**
 * The takeover summer keeps its own dates and faces straight: draft rights that June 1 has already passed, sweater
 * numbers, the C, injuries, and the season printed beside the GM's name.
 */
import { describe, expect, it } from 'vitest'
import type { Player } from '@domain'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from './career'

interface Internals {
  offseasonDateISO(): string
  rightsHomes(): Map<string, { path: string }>
}

describe('the takeover summer', () => {
  const data = generateFictionalWorld({ seed: 7123 } as never)
  const career = new Career(data, 7123, data.league.teams[9]!)
  career.startAtOffseason()
  const c = career as unknown as Internals

  it('no unsigned pick carries a rights date that has already gone by', () => {
    for (const [id, home] of c.rightsHomes()) {
      const p = data.players.get(id as Player['id'])!
      if (!p.rightsTeamId || p.rightsDeadlineYear === undefined || home.path === 'college') continue
      expect(p.rightsDeadlineYear, p.name).toBeGreaterThan(2026)
    }
    // Only this summer's date belongs on this summer's desk.
    for (const r of career.getOffseason()?.expiringRights ?? []) expect(r.date, r.name).toContain('2026')
  })

  it("names last season's captain as last season's while the C is still to be given", () => {
    const team = career.view().userTeam.teamId
    const texts = JSON.stringify(career.getTeamDynamics(team))
    expect(texts).not.toMatch(/"Captain [A-Z]/)
  })

  it('prints the season he was hired for', () => {
    expect(career.getGMLegacy().clubs[0]!.fromYear).toBe(2026)
    const board = career.getBoard()
    expect(board.vision!.plan[0]!.year).toBe(2026)
    expect(board.rankPending).toBe(true)
  })

  it('heals June knocks by camp and gives a new man a number nobody wears', () => {
    const roster = (): Player[] => data.teams.get(data.league.teams[9]!)!.roster.map((id) => data.players.get(id)!)
    const [knocked, first, second] = roster()
    knocked!.injuryStatus = { kind: 'upperBody', gamesRemaining: 1, description: 'upper-body injury', totalGames: 1 }
    second!.jerseyNumber = first!.jerseyNumber!
    for (let i = 0; i < 12; i++) career.advanceOffseason()
    expect(knocked!.injuryStatus).toBeNull()
    // The autumn turned the year on a season nobody played: no 0-0-0 finish, no banner for leading it.
    const page = JSON.stringify(career.getClubInfo(data.league.teams[9]! as string))
    expect(page).not.toContain('"0-0-0"')
    expect(page).not.toContain('"presidents":[2026')
    const numbers = roster().map((p) => p.jerseyNumber)
    expect(new Set(numbers).size).toBe(numbers.length)
    expect(first!.jerseyNumber).toBeDefined()
  })

  it("does not mail last spring's junior and European titles when camp opens", () => {
    for (let i = 0; i < 20 && career.getDashboard().phase === 'offseason'; i++) career.advanceOffseason()
    expect(career.getDashboard().phase).not.toBe('offseason')
    const titles = career.getWorldHistory().latestChampions.map((s) => s.championName).filter((n): n is string => !!n)
    expect(titles.length).toBeGreaterThan(3)
    const desk = (career as unknown as { news: { headline: string; reach?: string }[] }).news.filter((n) => n.reach !== 'ambient')
    expect(desk.filter((n) => titles.some((t) => n.headline.includes(t))).map((n) => n.headline)).toEqual([])
  })
}, 120_000)

describe('opening night', () => {
  it("dates the night's mail on the night, not on the board meeting's day", () => {
    const data = generateFictionalWorld({ seed: 7124 } as never)
    const career = new Career(data, 7124, data.league.teams[3]!)
    // The board meeting's date stands until the first game day is played.
    const c = career as unknown as { trainingCamp: unknown; boardMeetingYear: number | null }
    c.boardMeetingYear = career.year
    for (let i = 0; i < 12 && !career.getInbox().items.some((n) => n.headline.includes(': ') && /^[A-Z][a-z]{2} \d+: /.test(n.headline)); i++) career.step()
    const report = career.getInbox().items.find((n) => /^[A-Z][a-z]{2} \d+: /.test(n.headline))!
    expect(report).toBeDefined()
    expect(report.dateISO).toBeUndefined()
    expect(report.day).toBeGreaterThan(0)
  })

}, 120_000)
