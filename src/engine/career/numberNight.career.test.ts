/** Number nights inside a career: a date and a notice, held once whether the game is watched or simmed, two in a season, an old save. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain/player'
import { Career } from './career'
import type { ClubStatusState } from '@engine/story/clubStatus'

type G = { id: string; day: number; homeTeamId: string; awayTeamId: string; result: unknown }
type In = {
  clubStatus: ClubStatusState; year: number; phase: string; currentDay: number
  evaluateClubStatusNow(silent: boolean): void; retireLegendNumbers(): void; numberNightDesk(day: number): void
  buildBroadcastContext(h: string, a: string, day: number, playoff: boolean): { numberNight?: { number: number; here: boolean; club: string[][]; years: string }; storylines: Array<{ kind: string; detail: string }> }
  news: Array<{ headline: string; body: string; playerId?: string }>
  data: { players: Map<string, Player>; teams: Map<string, { id: string; roster: string[]; retiredNumbers?: Array<{ number: number }> }>; league: { teams: string[]; schedule: G[] } }
}
/** A club with `n` legends of twelve seasons who have just retired, their numbers retired for this season. */
function setup(n = 1): { career: Career; c: In; user: string; men: Player[]; nums: number[]; home: G[] } {
  const data = generateLeague({ seed: 4242 }), career = new Career(data, 4242, data.league.teams[0]!), c = career as unknown as In, user = data.league.teams[0]! as string
  const team = c.data.teams.get(user)!, men = team.roster.map((id) => c.data.players.get(id)!).filter((p) => p.position !== 'G').slice(0, n), nums = [71, 72].slice(0, n)
  for (const id of team.roster) { const p = c.data.players.get(id)!; if (nums.includes(p.jerseyNumber ?? 0)) p.jerseyNumber = 60 }
  men.forEach((p, k) => {
    for (let i = 0; i < 12; i++) p.stats.push({ season: c.year - 12 + i, teamId: user, gamesPlayed: 80, ev: { goals: 32, assists: 48, shots: 0, timeOnIce: 0 }, pp: { goals: 0, assists: 0, shots: 0, timeOnIce: 0 }, pk: { goals: 0, assists: 0, shots: 0, timeOnIce: 0 }, plusMinus: 0, penaltyMinutes: 0, saves: 0, shotsAgainst: 0, goalsAgainst: 0, shutouts: 0 } as unknown as Player['stats'][number])
    p.jerseyNumber = nums[k]!
  })
  c.evaluateClubStatusNow(true)
  for (const p of men) { p.retiredYear = c.year - 1; p.age = 39; team.roster = team.roster.filter((id) => id !== (p.id as string)); c.clubStatus.retiredFrom.push([p.id as string, user]) }
  c.retireLegendNumbers()
  // (retired a season ago, so the night is this season's)
  for (const q of c.clubStatus.ceremonies) q.year = c.year
  return { career, c, user, men, nums, home: c.data.league.schedule.filter((g) => g.homeTeamId === user).sort((a, b) => a.day - b.day) }
}
const mail = (c: In, p: Player): string[] => c.news.filter((x) => x.playerId === (p.id as string)).map((x) => `${x.headline} ${x.body}`)

describe('number nights in a career', () => {
  it('sets a date, says so before it, holds it once when the game is simmed, and says so after', () => {
    const { career, c, user, men, home } = setup(), p = men[0]!
    c.numberNightDesk(0)
    const q = c.clubStatus.ceremonies[0]!
    expect(q.gameId).toBe(home[0]!.id)
    const before = mail(c, p).length
    c.numberNightDesk(0)
    expect(mail(c, p).length).toBe(before)
    const ctx = c.buildBroadcastContext(user, home[0]!.awayTeamId, home[0]!.day, false)
    expect(ctx.numberNight).toMatchObject({ number: 71, here: true, years: `${c.year - 12} to ${c.year}`, club: [['Games', '960'], ['Goals', '384'], ['Points', '960']] })
    expect(ctx.storylines.filter((s) => s.kind === 'jerseyRetirement')).toHaveLength(1)
    expect(c.buildBroadcastContext(user, home[1]!.awayTeamId, home[1]!.day, false).numberNight).toBeUndefined()
    career.advance(home[0]!.day)
    expect(c.currentDay).toBeGreaterThanOrEqual(home[0]!.day)
    expect(q.held).toBe(true)
    const said = mail(c, p)
    expect(said.length).toBe(before + 1)
    expect(said.join(' ')).not.toMatch(/undefined|NaN|\{|\}/)
    career.advance(3)
    expect(mail(c, p).length).toBe(before + 1)
    expect(c.data.teams.get(user)!.retiredNumbers!.filter((r) => r.number === 71)).toHaveLength(1)
  }, 60_000)

  it('the banner is not up before its night, is there on the night, and stays', () => {
    const { career, c, home } = setup()
    c.numberNightDesk(0)
    const up = (): number[] => career.getOfficeView().rafters!.retired.map((r) => r.number)
    expect(up()).not.toContain(71)
    let g: ReturnType<Career['watchNext']> = null
    for (let i = 0; i < 40 && c.currentDay < home[0]!.day; i++) { g = career.watchNext(); if (g && c.currentDay < home[0]!.day) expect(g.homeRafters?.retired.map((r) => r.number) ?? []).not.toContain(71) }
    expect(g!.honoured).toMatchObject({ number: 71 })
    expect(g!.homeRafters!.retired.map((r) => r.number)).toContain(71)
    expect(g!.playerNames[g!.honoured!.id]).toBeUndefined()
    expect(g!.playerSkinTones![g!.honoured!.id]).toBeDefined()
    expect(up()).toContain(71)
  }, 90_000)

  it('two in one season have a night each, and a man the save no longer holds still gets his banner', () => {
    const { c, user, men, home } = setup(2)
    c.data.players.delete(men[1]!.id as string)
    c.numberNightDesk(0)
    const [a, b] = c.clubStatus.ceremonies.map((q) => home.find((g) => g.id === q.gameId)!)
    expect(b!.day - a!.day).toBeGreaterThanOrEqual(14)
    const ctx = c.buildBroadcastContext(user, b!.awayTeamId, b!.day, false)
    expect(ctx.numberNight).toMatchObject({ number: 72, here: false, career: [] })
    expect(mail(c, men[1]!).join(' ')).not.toMatch(/walks out|in the building|centre ice/)
    c.numberNightDesk(b!.day - 3)
    expect(mail(c, men[1]!).length).toBe(3)
  }, 60_000)

  it('a save from before the dates loads: past the opener the banner hangs, before it the night is still to come', () => {
    const { career, c } = setup()
    const early = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('a', '2026-01-01T00:00:00Z')))) as unknown as In
    expect(early.clubStatus.ceremonies[0]!.gameId).toBeDefined()
    career.advance(1)
    for (const q of c.clubStatus.ceremonies) { delete q.gameId; delete q.held; delete q.reminded }
    for (const g of c.data.league.schedule) if (g.homeTeamId === (career as unknown as { userTeamId: string }).userTeamId && !g.result) { g.result = { homeGoals: 2, awayGoals: 1, decidedBy: 'regulation' }; break }
    const late = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('b', '2026-01-01T00:00:00Z'))))
    expect((late as unknown as In).clubStatus.ceremonies[0]!.held).toBe(true)
    expect(late.getOfficeView().rafters!.retired.map((r) => r.number)).toContain(71)
  }, 90_000)
})
