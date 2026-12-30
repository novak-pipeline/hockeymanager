/** The Delegation tab and the sim run (work queue 17): every switch changes what the club does, and speed changes nothing. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { newOnDesk, NO_STOPS, type DeskState, type SimStops } from './simStops'

/* eslint-disable @typescript-eslint/no-explicit-any */
const fresh = (seed = 5): any => { const data = generateLeague({ seed }); return new Career(data, seed, data.league.teams[0]!) }
/** Past camp, with a captain, a few days into the season. */
function inSeason(seed = 5, day = 3): any {
  const c = fresh(seed)
  for (let i = 0; i < 60 && c.currentDay < day; i++) {
    if (c.captainsPending()) c.nameCaptainByCoach()
    if (c.squadRolesPending()) c.confirmSquadRoles(true)
    c.step()
  }
  return c
}
const save = (c: any): any => JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-01-01T00:00:00.000Z')))
const load = (s: any): any => Career.fromSnapshot(JSON.parse(JSON.stringify(s)))
const ALL: SimStops = { offers: true, injuries: true, mail: true, gameDay: true }

describe('the delegation switches', () => {
  it('saves the shootout list with the board, closes gaps and stands whoever draws the lines', () => {
    const c = fresh()
    c.setLineManagementMode('fillGaps')
    const l = structuredClone(c.userTeam.lines)
    const [a, b, d, e, f, g] = l.defensePairs.flat()
    const order = [a, b, d, e, f]
    c.setLines({ ...l, shootoutOrder: [a, a, ...order, g, l.goalies[0]] })
    expect(c.getTactics().lines.shootoutOrder).toEqual(order)
    c.saveLineSetup('Road')
    const restored = load(save(c))
    expect(restored.getTactics().lines.shootoutOrder).toEqual(order)
    restored.setLines({ ...l, shootoutOrder: [] })
    expect(restored.userTeam.shootoutOrder).toBeUndefined()
    restored.applyLineSetup('Road')
    expect(restored.userTeam.shootoutOrder).toEqual(order)
    const spare = c.userTeam.roster.find((id: string) => !l.defensePairs.flat().includes(id) && c.data.players.get(id).position === 'D')
    expect(spare).toBeTruthy()
    l.defensePairs[0][0] = spare
    restored.setLines({ ...l, shootoutOrder: order })
    expect(restored.userTeam.shootoutOrder).toEqual(order.slice(1))
    restored.setLineManagementMode('coach')
    expect(restored.userTeam.shootoutOrder).toEqual(order.slice(1))
    restored.setLines({ ...l, shootoutOrder: [] })
    expect(restored.userTeam.shootoutOrder).toBeUndefined()
  })
  it('lines: the coach dresses the better man who was sitting, or leaves the GM board alone', () => {
    const run = (mode: 'coach' | 'fillGaps'): boolean => {
      const c = inSeason()
      const ovr = (id: any): number => c.data.players.get(id).overall ?? 0
      const l = c.userTeam.lines
      const dressed = new Set(l.forwards.flat().map(String))
      const star = [...l.forwards.flat()].sort((a: any, b: any) => ovr(b) - ovr(a))[0]
      const sitting = c.userTeam.roster.filter((id: any) => !dressed.has(String(id)) && ['C', 'W'].includes(c.data.players.get(id).position) && !c.data.players.get(id).injuryStatus)
        .sort((a: any, b: any) => ovr(a) - ovr(b))[0]
      const fwd = l.forwards.map((x: any) => x.map((id: any) => String(id === star ? sitting : id)))
      c.setLines({
        forwards: fwd, defensePairs: l.defensePairs.map((x: any) => x.map(String)), goalies: l.goalies.map(String),
        powerPlayUnits: l.powerPlayUnits.map((x: any) => x.map((id: any) => String(id === star ? sitting : id))),
        penaltyKillUnits: l.penaltyKillUnits.map((x: any) => x.map((id: any) => String(id === star ? sitting : id))),
      })
      c.setLineManagementMode(mode)
      expect(c.getDelegation().lines).toEqual({ mode, ownBoard: true })
      c.step()
      return c.userTeam.lines.forwards.flat().includes(star)
    }
    expect(run('coach')).toBe(true)
    expect(run('fillGaps')).toBe(false)
  }, 120_000)

  it('meetings: left to the assistant GM, nobody is called into the room', () => {
    const convened = (mode: 'weekly' | 'delegate'): number => {
      const c = inSeason(642)
      c.setStaffMeetingMode(mode)
      expect(c.getDelegation().meetings.mode).toBe(mode)
      let n = 0
      for (let i = 0; i < 60; i++) { const had = c.staffMeetingScene !== null; c.step(); if (!had && c.staffMeetingScene) n++ }
      return n
    }
    expect(convened('delegate')).toBe(0)
    expect(convened('weekly')).toBeGreaterThan(0)
  }, 240_000)

  it('practice: his load is the one the players skate', () => {
    const tired = (load: 'push' | 'light'): number => {
      const c = inSeason()
      const off = Array.from({ length: 60 }, (_, i) => i + c.currentDay + 1).find((d) => !c.userGameDays().has(d))!
      c.currentDay = off - 1
      expect(c.setWeekLoad(load).ok).toBe(true)
      expect(c.getDelegation().practice).toMatchObject({ open: true, load })
      for (const id of c.userTeam.roster) c.data.players.get(id).fatigue = 20
      c.weekLoadMark = { year: c.year, day: off - 1 }
      c.applyWeekLoad(off)
      return c.userTeam.roster.reduce((n: number, id: any) => n + c.data.players.get(id).fatigue, 0)
    }
    expect(tired('push')).toBeGreaterThan(tired('light'))
  }, 120_000)

  it('staff deals: the assistant GM settles the window, or it waits for the GM', () => {
    const june = (mode: 'gm' | 'agm'): any => {
      const c = fresh(77)
      c.setStaffDealsMode(mode)
      c.phase = 'offseason'
      c.offseason = { stage: 'awards', summerBeat: 1, log: [], awards: [] }
      for (const m of c.myStaff()) m.contract.through = c.year
      c.openStaffWindow(true)
      return c
    }
    const his = june('agm')
    expect(his.staffDesk.cases).toHaveLength(0)
    expect(his.getDelegation().staffDeals.last).toBeTruthy()
    const mine = june('gm')
    expect(mine.staffDesk.cases.length).toBeGreaterThan(0)
    expect(mine.getDelegation().staffDeals).toEqual({ mode: 'gm' })
  }, 120_000)

  it('camp can be handed over while it runs, and only then', () => {
    const c = fresh()
    c.openTrainingCamp(c.userTeam, c.data.teams.get(c.userTeam.affiliateId))
    const live = (): string[] => c.getDelegation().handOvers.filter((h: any) => h.live).map((h: any) => h.id)
    expect(live()).toContain('camp')
    expect(c.getDelegation().practice.open).toBe(false)
    c.delegateTrainingCamp()
    expect(live()).not.toContain('camp')
  }, 120_000)

  it('the switches are in the save, and opening the tab changes nothing', () => {
    const c = inSeason()
    c.setLineManagementMode('fillGaps')
    c.setStaffMeetingMode('delegate')
    c.setStaffDealsMode('agm')
    const staff = c.getDelegation().practice.staffLoad
    c.setWeekLoad(staff === 'push' ? 'light' : 'push')
    const before = save(c)
    const view = c.getDelegation()
    expect(save(c)).toEqual(before)
    expect(load(before).getDelegation()).toEqual(view)
  }, 120_000)
})

describe('the sim run', () => {
  it('day by day with the desk read each night ends in the same season as one jump', () => {
    const start = save(inSeason(9, 6))
    const jump = load(start)
    jump.advance(7)
    const slow = load(start)
    let days = 0
    for (let i = 0; i < 7; i++) { days++; slow.getDelegation(); if (slow.simDay(NO_STOPS, { first: i === 0 }).over) break }
    const other = load(start)
    for (let i = 0; i < days; i++) other.simDay(ALL, { first: true })
    expect(save(slow)).toEqual(save(jump))
    expect(save(other)).toEqual(save(jump))
  }, 240_000)

  it('To game plays the same days as the old button', () => {
    const start = save(inSeason(9, 6))
    const jump = load(start)
    jump.advanceToNextGame()
    const run = load(start)
    for (let i = 0; i < 200 && !run.simDay(NO_STOPS, { first: i === 0, toGame: true }).over; i++) { /* on */ }
    expect(save(run)).toEqual(save(jump))
  }, 240_000)

  it('stops on the morning of a game when asked, and the next press plays it', () => {
    const c = inSeason(9, 6)
    const stops = { ...NO_STOPS, gameDay: true }
    let r: any
    for (let i = 0; i < 30; i++) { const before = c.userGamesPlayed(); r = c.simDay(stops, { first: i === 0 }); if (i > 0) expect(c.userGamesPlayed()).toBe(before); if (r.over) break }
    expect(r.stop?.kind).toBe('gameDay')
    const played = c.userGamesPlayed()
    c.simDay(stops, { first: true })
    expect(c.userGamesPlayed()).toBe(played + 1)
  }, 240_000)

  it('only something new and ticked stops it', () => {
    const none: DeskState = { offers: [], hurt: [], talks: [], meetings: [] }
    const full: DeskState = {
      offers: [{ id: 'o1', club: 'Harbor City' }], hurt: [{ id: 'p1', name: 'A Depth', what: 'knee', rating: 50 }, { id: 'p2', name: 'A Star', what: 'wrist', rating: 80 }],
      talks: [{ id: 't1', name: 'A Man' }], meetings: [{ key: 'staffMeeting', screen: 'staffBriefing' }],
    }
    expect(newOnDesk(none, full, NO_STOPS)).toBeNull()
    expect(newOnDesk(full, full, ALL)).toBeNull()
    expect(newOnDesk(none, full, ALL)).toMatchObject({ kind: 'offer', who: 'Harbor City' })
    expect(newOnDesk(none, full, { ...ALL, offers: false })).toMatchObject({ kind: 'injury', who: 'A Star', what: 'wrist' })
    expect(newOnDesk(none, full, { ...NO_STOPS, mail: true })).toMatchObject({ kind: 'meeting', screen: 'staffBriefing' })
    expect(newOnDesk({ ...none, meetings: full.meetings }, full, { ...NO_STOPS, mail: true })).toMatchObject({ kind: 'talk', who: 'A Man' })
  })
})
