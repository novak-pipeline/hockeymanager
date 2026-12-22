/**
 * The first hour of a new career (docs/FIRST-HOUR.md, third pass): from the signed contract to the board meeting, nothing on
 * screen may contradict something the GM was already told, and no press may be spent on an empty day.
 */
import { describe, expect, it } from 'vitest'
import { asPlayerId, type TeamId } from '@domain'
import { generateLeague } from '@data/generate'
import { buildPreseasonOdds, type TeamDescriptor } from '@engine/story/expectations'
import type { Rng } from '@engine/shared/rng'
import { Career } from './career'
import { newestFirst, newsDate } from './inboxHygiene'
import { finishBar } from './boardMeeting'

interface Inner {
  userTeam: { roster: string[]; captainId?: string }
  userTeamId: string
  lockerRooms: Map<string, { captainId: string | null }>
  boardState: { mandate: string; mandateText: string; targetRank: number; plan?: { startYear: number } }
  expectationsState: { preseason: Array<{ teamId: string; predictedRank: number }> }
  teamDescriptors(): TeamDescriptor[]
  rngFor(...keys: number[]): Rng
  calendarSpans(): Array<{ label: string }>
}
const inner = (c: Career): Inner => c as unknown as Inner

/** A career the GM has just signed for; `expire` puts deals on his June desk (generated ones all have a year left). */
function takeover(seed: number, club: number, expire = false): Career {
  const data = generateLeague({ seed })
  const id = data.league.teams[club]!
  if (expire) {
    for (const [i, pid] of data.teams.get(id)!.roster.entries()) {
      if (i % 4 !== 0) continue
      const p = data.players.get(pid)!
      p.contract = { ...p.contract, yearsRemaining: 0 }
    }
  }
  const c = new Career(data, seed, id)
  c.startAtOffseason()
  return c
}

function pressUntil(c: Career, stop: (c: Career) => boolean): string[] {
  const dates: string[] = []
  for (let i = 0; i < 60 && !stop(c); i++) {
    if (c.getDashboard().continueLabel?.startsWith('Name your captain')) {
      const x = inner(c)
      const cap = x.userTeam.roster[0]!
      x.userTeam.captainId = cap
      x.lockerRooms.get(x.userTeamId)!.captainId = cap
    }
    if (c.getDashboard().phase === 'offseason') c.advanceOffseason()
    else c.step()
    dates.push(c.getDashboard().date)
  }
  return dates
}
const inCamp = (c: Career): boolean => c.getDashboard().phase === 'regularSeason'
const at = (iso: string) => (c: Career): boolean => c.getDashboard().date >= iso

describe('day one tells him one season and one bar', () => {
  it('no mail on the desk names the season that already ended', () => {
    const c = takeover(424242, 0)
    for (const n of c.getInbox().items) expect(`${n.headline} ${n.body}`, n.headline).not.toMatch(/2025|2026–2027/)
  })

  it("the owner's mandate is in the inbox, as the contract says, under the season he will run", () => {
    const c = takeover(424242, 0)
    const m = c.getInbox().items.filter((n) => n.headline.startsWith('Owner sets the'))
    expect(m).toHaveLength(1)
    expect(m[0]!.headline).toContain('2026–27')
    expect(m[0]!.body).toContain(inner(c).boardState.mandateText)
  })

  it('September holds him to the bar he was given in June', () => {
    for (const [seed, club] of [[424242, 0], [424242, 9], [7, 3]] as const) {
      const c = takeover(seed, club)
      const june = { ...inner(c).boardState }
      pressUntil(c, inCamp)
      const sept = inner(c).boardState
      expect(sept.mandate).toBe(june.mandate)
      expect(sept.targetRank).toBe(june.targetRank)
      expect(sept.mandateText.startsWith(june.mandateText)).toBe(true)
      expect(c.getInbox().items.filter((n) => n.headline.startsWith('Owner sets the'))).toHaveLength(1)
    }
  }, 120_000)

  it('a rebuild he inherits starts with his first season, not the one before he was hired', () => {
    const c = takeover(424242, 9)
    expect(inner(c).boardState.plan?.startYear).toBe(2026)
    pressUntil(c, inCamp)
    expect(inner(c).boardState.mandateText).toContain('Season 1 of the 3-year plan')
  }, 60_000)
})

describe('the press picks clubs on their rosters', () => {
  it('a season nobody played does not move the preseason picks', () => {
    // An unplayed table is the alphabet. It used to count for 30% of the pick, and the 31st-best roster was picked 12th.
    // Same rosters, same draw, no table: the same order.
    const c = takeover(424242, 9)
    pressUntil(c, inCamp)
    const x = inner(c)
    const again = buildPreseasonOdds({ teams: x.teamDescriptors(), year: 2026, rng: x.rngFor(9101) })
    expect(x.expectationsState.preseason.map((p) => p.teamId)).toEqual(again.state.preseason.map((p) => p.teamId))
  }, 60_000)

  it('a club that has not played has no place in the table to quote', () => {
    const c = takeover(424242, 0)
    pressUntil(c, inCamp)
    expect(c.getDashboard().nextGame?.opponentRank).toBe(0)
  }, 60_000)
})

describe('the July calendar and the camp name the same preseason opponents', () => {
  it('for a handful of clubs', () => {
    const named = (c: Career): string => inner(c).calendarSpans().map((s) => s.label).find((l) => l.startsWith('Preseason'))!
    for (const [seed, club] of [[424242, 0], [424242, 9], [7, 20]] as const) {
      const c = takeover(seed, club)
      const july = named(c)
      pressUntil(c, inCamp)
      expect(named(c)).toBe(july)
      const abbrs = /\((.*)\)/.exec(july)![1]!.split(', ')
      expect(c.getTrainingCamp()!.schedule![4]!.activity).toContain(abbrs[0])
      pressUntil(c, at('2026-09-22'))
      expect((c.getTrainingCamp()!.games ?? []).filter((g) => g.kind === 'preseason').map((g) => g.opponentAbbr)).toEqual(abbrs)
    }
  }, 180_000)
})

describe('the June window', () => {
  it('an empty desk goes from the first day of the window to the morning of July 1', () => {
    const c = takeover(424242, 0)
    const dates = pressUntil(c, (x) => x.getOffseason()?.stage === 'freeAgency')
    expect(dates).toEqual(['2026-06-23', '2026-06-24', '2026-06-27', '2026-07-01'])
    // The days in between still happened.
    expect(c.getInbox().items.some((n) => n.dateISO === '2026-06-28' && /Hall/.test(n.headline))).toBe(true)
  })

  it('a desk with contracts on it gets every day, and each label names the day the press lands on', () => {
    const c = takeover(424242, 0, true)
    pressUntil(c, at('2026-06-27'))
    expect(c.getDashboard().offseasonStageLabel).toBe('Re-signing window — day 1 of 4')
    const seen: string[] = []
    for (let i = 0; i < 4; i++) {
      const label = c.getDashboard().continueLabel ?? ''
      c.advanceOffseason()
      const d = c.getDashboard()
      seen.push(d.date)
      const day = /window, (?:day (\d)|(last day))$/.exec(label)
      if (day) expect(d.offseasonStageLabel).toBe(day[2] ? 'Re-signing window — last day, July 1' : `Re-signing window — day ${day[1]} of 4`)
    }
    expect(seen).toEqual(['2026-06-28', '2026-06-29', '2026-06-30', '2026-07-01'])
  })

  it('draft rights that run out in August do not hold late June, and are still his on July 1', () => {
    const c = takeover(424242, 0)
    const x = c as unknown as { rightsRunningOut(): unknown[] }
    x.rightsRunningOut = () => [{ playerId: 'pick', name: 'A Pick', position: 'C', age: 22, club: 'College', date: '2026-08-15', advice: 'Sign' }]
    pressUntil(c, at('2026-06-27'))
    expect(c.getDashboard().continueLabel).toBe('Continue — July 1, market day')
    c.advanceOffseason()
    expect(c.getDashboard().date).toBe('2026-07-01')
    expect(c.getOffseason()!.decisions!.map((d) => d.id)).toContain('rights')
  })

  it('an offer of his to a free agent holds the calendar to a day at a time', () => {
    const c = takeover(424242, 0)
    pressUntil(c, at('2026-06-27'))
    ;(c as unknown as { faPendingOffers: unknown[] }).faPendingOffers.push({ playerId: asPlayerId('nobody') })
    expect(c.getDashboard().continueLabel).toBe('Continue — re-signing window, day 2')
  })

  it('the market days are numbered as the calendar numbers them', () => {
    const c = takeover(424242, 0)
    pressUntil(c, at('2026-07-01'))
    for (let i = 0; i < 5; i++) {
      const d = c.getDashboard()
      expect(d.offseasonStageLabel).toBe(`Free agency — day ${Number(d.date.slice(8))}`)
      c.advanceOffseason()
    }
  })

  it('July 1 says why there is more cap space than there was in June', () => {
    const c = takeover(424242, 0)
    const teams = (c as unknown as { data: { teams: Map<TeamId, { finances: { salaryCap: number } }> } }).data.teams
    const cap = (): number => teams.get(inner(c).userTeamId as TeamId)!.finances.salaryCap
    const june = cap()
    pressUntil(c, at('2026-07-01'))
    expect(cap()).toBeGreaterThan(june)
    const mail = c.getInbox().items.find((n) => n.headline.startsWith('The cap goes up to'))
    expect(mail?.body).toContain('up from $95.5 million')
    expect(mail?.body).not.toMatch(/[{}]|undefined|NaN/)
  })
})

describe('mail order', () => {
  it('runs newest first through the summer, when every match-day number is 0', () => {
    const c = takeover(424242, 0)
    pressUntil(c, at('2026-09-22'))
    const items = [...c.getInbox().items].sort(newestFirst)
    const dates = items.map(newsDate)
    expect(dates).toEqual([...dates].sort().reverse())
    expect(dates[0]).toBe('2026-09-22')
    expect(items.find((n) => n.headline === 'Training camp opens')?.dateISO).toBe('2026-09-15')
  }, 60_000)

  it('counts ids as numbers', () => {
    const at0 = (id: string) => ({ id, day: 0, year: 2026, dateISO: '2026-07-01' })
    expect([at0('n9'), at0('n24'), at0('n10')].sort(newestFirst).map((n) => n.id)).toEqual(['n24', 'n10', 'n9'])
  })
})

it('nobody promises to finish "1st or better"', () => {
  expect(finishBar(1)).toBe('first overall')
  expect(finishBar(8)).toBe('8th or better')
})
