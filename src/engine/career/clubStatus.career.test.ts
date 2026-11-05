/**
 * Club status inside a real Career: persistence after a man leaves, the
 * bounded fan toll for trading/releasing a favourite, homecomings, number
 * retirement, and an old save rebuilding its standings from history on load.
 *
 * Career history is written straight onto players (season lines at a club)
 * rather than simmed, so each case is fast and exact. The multi-season tier
 * distribution is measured by clubStatus.harness.test.ts (CS_RUN=1).
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain/player'
import { Career } from './career'
import { DEPARTURE_CONFIDENCE_CAP, DEPARTURE_FANS_CAP, type ClubStatusState } from '@engine/story/clubStatus'

type Internals = {
  clubStatus: ClubStatusState
  fanInterest: number
  boardState: { confidence: number }
  evaluateClubStatusNow(silent: boolean): void
  clubStatusScan(): void
  retireLegendNumbers(): void
  news: Array<{ headline: string; body: string; playerId?: string }>
  data: { players: Map<string, Player>; teams: Map<string, { id: string; roster: string[]; retiredNumbers?: Array<{ number: number; player: string; playerId?: string }> }>; league: { teams: string[] } }
}

function seasonLine(year: number, teamId: string, g: number, a: number): Player['stats'][number] {
  return {
    season: year, teamId, gamesPlayed: 80,
    ev: { goals: g, assists: a, shots: 0, timeOnIce: 0 }, pp: { goals: 0, assists: 0, shots: 0, timeOnIce: 0 },
    pk: { goals: 0, assists: 0, shots: 0, timeOnIce: 0 }, plusMinus: 0, penaltyMinutes: 30,
    saves: 0, shotsAgainst: 0, goalsAgainst: 0, shutouts: 0,
  }
}

/** Give a player `seasons` years of franchise-great production at a club. */
function makeGreat(p: Player, teamId: string, seasons: number, startYear: number, ppg = 1): void {
  for (let i = 0; i < seasons; i++) p.stats.push(seasonLine(startYear - seasons + i, teamId, Math.round(32 * ppg), Math.round(48 * ppg)))
}

function setup(): { career: Career; c: Internals; user: string; other: string } {
  const data = generateLeague({ seed: 4242 })
  const career = new Career(data, 4242, data.league.teams[0]!)
  const c = career as unknown as Internals
  return { career, c, user: data.league.teams[0]! as string, other: data.league.teams[1]! as string }
}

function skaters(c: Internals, teamId: string): Player[] {
  return c.data.teams.get(teamId)!.roster.map((id) => c.data.players.get(id)!).filter((p) => p.position !== 'G')
}

describe('club status in a career', () => {
  it('a legend stays a legend after he is traded away, and comes home to a welcome', () => {
    const { career, c, other } = setup()
    const p = skaters(c, other)[0]!
    makeGreat(p, other, 12, career.year)
    c.evaluateClubStatusNow(true)
    const rec = () => c.clubStatus.records.find((r) => r.playerId === (p.id as string) && r.teamId === other)!
    expect(rec().tier).toBe('legend')
    expect(career.getClubInfo(other).wall?.some((w) => w.playerId === (p.id as string) && w.current)).toBe(true)

    // Move him to a third club.
    const third = c.data.league.teams[2]!
    c.data.teams.get(other)!.roster = c.data.teams.get(other)!.roster.filter((id) => id !== p.id)
    c.data.teams.get(third)!.roster.push(p.id)
    c.clubStatusScan()
    expect(rec().tier).toBe('legend')
    expect(rec().departed?.how).toBe('walked')
    const card = career.getClubInfo(other).wall!.find((w) => w.playerId === (p.id as string))!
    expect(card.current).toBe(false)
    expect(career.getPlayer(p.id as string).clubStatus?.some((s) => s.teamId === other && s.tier === 'legend')).toBe(true)
    // A re-evaluation (next rollover) never takes it away.
    c.evaluateClubStatusNow(false)
    expect(rec().tier).toBe('legend')

    // Back home a season later → a homecoming story.
    rec().departed = { year: career.year - 1, how: 'traded' }
    c.data.teams.get(third)!.roster = c.data.teams.get(third)!.roster.filter((id) => id !== p.id)
    c.data.teams.get(other)!.roster.push(p.id)
    const before = c.news.length
    c.clubStatusScan()
    expect(rec().departed).toBeUndefined()
    expect(c.news.slice(0, c.news.length - before + 1).some((n) => n.playerId === (p.id as string) && /home|back|Welcome/i.test(n.headline))).toBe(true)
  })

  it('releasing favourites costs the GM a little, and never more than the season cap', () => {
    const { career, c, user } = setup()
    const ps = skaters(c, user).slice(0, 5)
    for (const p of ps) makeGreat(p, user, 12, career.year)
    c.evaluateClubStatusNow(true)
    expect(c.clubStatus.records.filter((r) => r.teamId === user && r.tier === 'legend').length).toBeGreaterThanOrEqual(5)
    const fans0 = c.fanInterest
    const conf0 = c.boardState.confidence
    for (const p of ps) {
      career.releasePlayer(p.id as string)
      c.clubStatusScan()
    }
    const fanDrop = fans0 - c.fanInterest
    const confDrop = conf0 - c.boardState.confidence
    expect(fanDrop).toBeGreaterThan(0)
    expect(fanDrop).toBeLessThanOrEqual(DEPARTURE_FANS_CAP)
    expect(confDrop).toBeLessThanOrEqual(DEPARTURE_CONFIDENCE_CAP)
    expect(c.news.some((n) => /release|cut loose/i.test(n.headline) && /fan interest/i.test(n.body))).toBe(true)
    // Still legends at the club.
    for (const p of ps) expect(c.clubStatus.records.find((r) => r.playerId === (p.id as string))!.tier).toBe('legend')
  })

  it('a legend who retires from his club gets his number retired, with a ceremony', () => {
    const { career, c, other } = setup()
    const p = skaters(c, other)[0]!
    makeGreat(p, other, 12, career.year)
    p.jerseyNumber = 77
    for (const id of c.data.teams.get(other)!.roster) {
      const q = c.data.players.get(id)!
      if (q !== p && q.jerseyNumber === 77) q.jerseyNumber = 76
    }
    c.evaluateClubStatusNow(true)
    // He retires off the roster.
    p.retiredYear = career.year
    c.data.teams.get(other)!.roster = c.data.teams.get(other)!.roster.filter((id) => id !== p.id)
    c.clubStatus.retiredFrom.push([p.id as string, other])
    c.retireLegendNumbers()
    const team = c.data.teams.get(other)!
    expect(team.retiredNumbers?.some((r) => r.number === 77 && r.playerId === (p.id as string))).toBe(true)
    expect(c.clubStatus.ceremonies.some((x) => x.teamId === other && x.number === 77 && x.year === career.year + 1)).toBe(true)
    expect(c.news.some((n) => /No\. 77|77 again/.test(n.headline))).toBe(true)
    // Retiring it twice is a no-op.
    c.retireLegendNumbers()
    expect(team.retiredNumbers!.filter((r) => r.number === 77).length).toBe(1)
    expect(career.getClubInfo(other).retiredNumbers?.some((r) => r.number === 77)).toBe(true)
  })

  it('an old save (no clubStatus) rebuilds its standings from history on load', () => {
    const { career, c, other } = setup()
    const p = skaters(c, other)[0]!
    makeGreat(p, other, 11, career.year)
    const snap = career.exportSnapshot('t', '2026-01-01T00:00:00Z') as unknown as Record<string, unknown>
    delete snap.clubStatus
    const loaded = Career.fromSnapshot(snap as never)
    const census = loaded.clubStatusCensus().find((x) => x.teamId === other)!
    expect(census.legend).toBeGreaterThanOrEqual(1)
    expect(loaded.getClubInfo(other).wall?.some((w) => w.playerId === (p.id as string))).toBe(true)
    // And a save that has it round-trips exactly.
    const again = Career.fromSnapshot(JSON.parse(JSON.stringify(loaded.exportSnapshot('t2', '2026-01-01T00:00:00Z'))))
    expect(again.clubStatusCensus()).toEqual(loaded.clubStatusCensus())
  })

  it('club info works for every NHL club, and squads carry the badge', () => {
    const { career, c, other } = setup()
    const p = skaters(c, other)[0]!
    makeGreat(p, other, 12, career.year)
    c.evaluateClubStatusNow(true)
    for (const tid of c.data.league.teams) {
      const info = career.getClubInfo(tid)
      expect(info.teamId).toBe(tid)
      expect(info.staffHeadline?.coach?.name).toBeTruthy()
    }
    const row = career.getSquadFor(other).rows.find((r) => r.playerId === (p.id as string))!
    expect(row.clubStatus).toBe('legend')
    expect(career.getBoard().vision?.objectives.length).toBeGreaterThan(0)
  })
})
