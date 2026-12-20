/**
 * Scouting trips: booking costs money and one live trip per scout; a scout at
 * the World Juniors leaves his brief, sees the whole field (each kid lands in
 * his own viewing history with a real read), and files a trip report; with
 * nobody there the department gets only the broadcast floor. Junior playoffs
 * move a kid's stock a little. Report prose has no unfilled slots.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { LeagueData } from '@data/generate'
import { asPlayerId, asTeamId, type Player } from '@domain'
import type { ScoutingState } from '@domain/scouting'
import { Career } from './career'
import { intlCalendar } from '@engine/world/intlCalendar'
import {
  TRAVEL_BUDGET, TRIP_COST, TRIP_LOOK, TRIP_POOLS, awayScoutIds, bookTrip, cancelTrip, playoffStock, rollTrips, tripReport, travelLeft,
  PLAYOFF_STOCK_RANGE,
} from '@engine/league/scoutTrips'
import { knowledgeOf } from '@engine/league/scouting'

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
    data.teams.set(tid, { ...structuredClone(template), id: tid, name: `${nation} Juniors`, abbreviation: `J${ni}`, roster })
  })
  return data
}

function worldCareer(seed: number): any {
  const data = worldData(seed)
  const c = new Career(data, seed, data.league.teams[0]!) as any
  c.data.league.competitions = [{ id: 'jr', name: 'Junior League', abbrev: 'OHL', nation: 'Canada', tier: 'background', standings: [], schedule: [], teamIds: NATIONS.map((_, ni) => asTeamId(`jr-${ni}`)) }]
  return c
}

const empty = (): ScoutingState => ({ knowledge: [], assignments: [] })

describe('trip booking (pure)', () => {
  it('charges the budget, one live trip per scout, refunds a cancel', () => {
    const s = empty()
    expect(bookTrip(s, { scoutId: 'a', event: 'worldJuniors', year: 2026, label: 'WJC' }).ok).toBe(true)
    expect(travelLeft(s, 2026)).toBe(TRAVEL_BUDGET - TRIP_COST.worldJuniors)
    expect(bookTrip(s, { scoutId: 'a', event: 'u18Worlds', year: 2026, label: 'U18' }).ok).toBe(false)
    expect(cancelTrip(s, 'a').ok).toBe(true)
    expect(travelLeft(s, 2026)).toBe(TRAVEL_BUDGET)
  })

  it('the budget runs out', () => {
    const s = empty()
    let booked = 0
    for (let i = 0; i < 10; i++) if (bookTrip(s, { scoutId: `s${i}`, event: 'worldJuniors', year: 2026, label: 'WJC' }).ok) booked++
    expect(booked).toBe(Math.floor(TRAVEL_BUDGET / TRIP_COST.worldJuniors))
  })

  it('a new season resets the money and drops stale bookings', () => {
    const s = empty()
    bookTrip(s, { scoutId: 'a', event: 'combine', year: 2026, label: 'Combine' })
    rollTrips(s, 2027)
    expect(s.trips).toEqual([])
    expect(travelLeft(s, 2027)).toBe(TRAVEL_BUDGET)
  })

  it('junior playoff stock stays inside its range', () => {
    const lines = [
      { playerId: 'hot', position: 'C', gp: 12, pts: 20 },
      { playerId: 'cold', position: 'W', gp: 8, pts: 0 },
      { playerId: 'few', position: 'C', gp: 2, pts: 6 },
      { playerId: 'g', position: 'G', gp: 10, pts: 0, sv: 280, sa: 296 },
    ]
    const m = playoffStock(lines, new Set(['hot']))
    expect(m.get('hot')).toBe(PLAYOFF_STOCK_RANGE.max)
    expect(m.get('cold')).toBe(-1)
    expect(m.has('few')).toBe(false)
    expect(m.get('g')).toBe(2)
  })

  it('report prose is filled for every kind', () => {
    for (const event of ['worldJuniors', 'combine', 'playoffs'] as const) {
      for (let k = 0; k < 8; k++) {
        const rep = tripReport({
          scoutName: 'Ollie Berg', event, label: 'Test Event', seen: 240, key: `k${k}`,
          kids: k % 3 === 0 ? [] : [
            { playerId: 'a', name: 'Kid A', tag: 'SWE, C', line: '4G 3A in 7 games', reason: 'The hands are pro-level now.', lean: 3, value: 150 },
            { playerId: 'b', name: 'Kid B', tag: 'CAN, D', reason: 'Heavy feet.', lean: -3, value: 160 },
          ],
        })
        expect(rep.headline + rep.body).not.toMatch(/\{|\}|undefined/)
        expect(rep.headline).toMatch(/Ollie Berg/)
      }
    }
    for (const pool of Object.values(TRIP_POOLS)) for (const v of pool) expect(v.text).not.toMatch(/\b(delve|showcase|pivotal|crucial|elevate)\b/i)
  })
})

describe('trips in a career', () => {
  it('a scout at the World Juniors leaves his brief, sees the field, files a report', () => {
    const c = worldCareer(4242)
    c.syncScoutRoster()
    const scout = c.userScoutStaff()[0]
    const opts = c.getScouting().trips.options
    expect(opts.some((o: any) => o.event === 'worldJuniors')).toBe(true)
    expect(c.bookScoutTrip(scout.id, 'worldJuniors').ok).toBe(true)
    expect(c.getScouting().trips.spent).toBe(TRIP_COST.worldJuniors)
    const wjc = intlCalendar(c.year).find((e) => e.kind === 'worldJuniors')!
    c.tickInternational(wjc.selectionDay)
    c.tickInternational(wjc.startDay)
    expect(awayScoutIds(c.scouting).has(scout.id)).toBe(true)
    const before = c.newsCounter
    c.tickInternational(wjc.finalDay)
    const rec = c.worldHist().international.find((r: any) => r.kind === 'worldJuniors')
    const ids: string[] = rec.rosters.flatMap(([, r]: [string, string[]]) => r)
    const hist = new Set((c.scouting.scoutHistory ?? []).find(([sid]: [string]) => sid === scout.id)?.[1] ?? [])
    for (const id of ids) {
      expect(hist.has(id)).toBe(true)
      expect(knowledgeOf(c.scouting, id)).toBeGreaterThanOrEqual(TRIP_LOOK.worldJuniors.scout[0])
    }
    const trip = c.scouting.trips.find((t: any) => t.scoutId === scout.id)
    expect(trip.status).toBe('done')
    expect(awayScoutIds(c.scouting).has(scout.id)).toBe(false)
    const mail = c.news.slice(0, c.newsCounter - before + 5).find((n: any) => n.category === 'scouting' && n.headline.includes(scout.name))
    expect(mail, 'trip report filed').toBeTruthy()
    expect(mail.body).not.toMatch(/\{|\}|undefined/)
  })

  it('with nobody there the department only gets the broadcast floor', () => {
    const c = worldCareer(4242)
    c.syncScoutRoster()
    const wjc = intlCalendar(c.year).find((e) => e.kind === 'worldJuniors')!
    c.tickInternational(wjc.selectionDay)
    c.tickInternational(wjc.startDay)
    c.tickInternational(wjc.finalDay)
    const rec = c.worldHist().international.find((r: any) => r.kind === 'worldJuniors')
    const standout = new Set<string>([...rec.leaders, ...rec.allStars].map((l: any) => l.playerId))
    const plain = rec.rosters.flatMap(([, r]: [string, string[]]) => r).filter((id: string) => !standout.has(id))
    const avg = plain.reduce((s: number, id: string) => s + knowledgeOf(c.scouting, id), 0) / plain.length
    expect(avg).toBeLessThan(TRIP_LOOK.worldJuniors.scout[0])
  })

  it('an away scout is skipped by the daily brief', () => {
    const c = worldCareer(99)
    c.syncScoutRoster()
    const scout = c.userScoutStaff()[0]
    c.scouting.trips = [{ scoutId: scout.id, event: 'worldJuniors', year: c.year, label: 'x', cost: 0, status: 'away' }]
    const histBefore = JSON.stringify((c.scouting.scoutHistory ?? []).find(([sid]: [string]) => sid === scout.id) ?? null)
    c.tickScoutsToday(5)
    const histAfter = JSON.stringify((c.scouting.scoutHistory ?? []).find(([sid]: [string]) => sid === scout.id) ?? null)
    expect(histAfter).toBe(histBefore)
  })

  it('trips survive a save and load', () => {
    const c = worldCareer(4242)
    c.syncScoutRoster()
    const scout = c.userScoutStaff()[0]
    c.bookScoutTrip(scout.id, 'combine')
    const snap = c.exportSnapshot('t', '2026-01-01T00:00:00Z')
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(snap))) as any
    expect(back.scouting.trips?.[0]?.event).toBe('combine')
    expect(back.scouting.travel?.spent).toBe(TRIP_COST.combine)
  })
})
