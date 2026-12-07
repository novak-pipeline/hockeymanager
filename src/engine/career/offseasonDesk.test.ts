/**
 * The offseason desk: what waits on the GM is listed first, in the order the
 * summer runs, and the same count sits on the sidebar's Offseason item.
 * Owner, 2026-12-06: "the screen for offseason stuff needs its own dedicated
 * easier to find area. and i dont like how the reccomendations overtake the
 * important parts for resigning, arbitration awards, etc etc".
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { buildNav } from '../../renderer/components/navConfig'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
function summer(seed = 9090): { career: Career; c: any } {
  const data = generateLeague({ seed })
  // Three contracts are up: two young men (restricted) and a veteran.
  const team = data.teams.get(data.league.teams[4]!)!
  team.roster.slice(0, 3).forEach((id, i) => {
    const p = data.players.get(id)!
    p.contract.yearsRemaining = 0
    p.age = i < 2 ? 23 : 33
  })
  const career = new Career(data, seed, data.league.teams[4]!)
  career.startAtOffseason()
  return { career, c: career as any }
}

describe('what waits on the GM', () => {
  it('the re-signing window lists qualifying offers and unsigned players, and tendering clears the first', () => {
    const { career } = summer()
    const view = career.getOffseason()!
    expect(view.stage).toBe('resign')
    const rfas = view.expiring.filter((r) => r.qoStatus === 'open' && r.farm?.priority !== 'depth')
    const qo = view.decisions!.find((d) => d.id === 'qualifying')
    expect(view.expiring.length).toBeGreaterThanOrEqual(3)
    expect(rfas.length).toBeGreaterThan(0)
    if (rfas.length > 0) {
      expect(qo?.count).toBe(rfas.length)
      expect(qo?.anchor).toBe('resign')
      expect(qo?.ifLeft).toMatch(/July 1/)
      // The sidebar number counts decisions, never the plain list of expiring men.
      const unsigned = view.decisions!.find((d) => d.id === 'unsigned')?.count ?? 0
      const total = view.decisions!.reduce((n, d) => n + d.count, 0)
      expect(career.getDashboard().offseasonDecisions).toBe(total - unsigned)
      for (const r of rfas) career.tenderQualifyingOffer(r.playerId)
      expect(career.getOffseason()!.decisions!.some((d) => d.id === 'qualifying')).toBe(false)
    } else {
      expect(qo).toBeUndefined()
    }
  })

  it('runs in the order of the summer, and every line says what happens if it is left', () => {
    const { career, c } = summer(9091)
    // Put one of everything the resign stage can hold on the desk.
    const view = career.getOffseason()!
    const row = view.expiring.find((r) => r.status === 'pending')!
    c.resignOffers.push({ playerId: row.playerId, salary: 1_000_000, years: 1, status: 'countered', counterSalary: 1_200_000, counterYears: 2, decideDay: 9, note: 'n' })
    c.offerSheets.push({ playerId: row.playerId, fromTeamId: c.data.league.teams[0], salary: 2_000_000, years: 2, decideDay: 3 })
    const ids = career.getOffseason()!.decisions!.map((d) => d.id)
    const order = ['draft', 'offerSheets', 'counters', 'qualifying', 'unsigned', 'rights', 'arbitrationSettle', 'arbitrationAward', 'roster']
    expect([...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b))).toEqual(ids)
    expect(ids).toContain('offerSheets')
    expect(ids).toContain('counters')
    for (const d of career.getOffseason()!.decisions!) {
      expect(d.ifLeft.length).toBeGreaterThan(10)
      expect(d.count).toBeGreaterThan(0)
      expect(d.label).not.toMatch(/undefined|NaN/)
    }
  })

  it('an arbitration case is a decision before the hearing and after it', () => {
    const { career, c } = summer(9092)
    c.offseason.stage = 'freeAgency'
    c.offseason.faDay = 2
    const pid = c.userTeam.roster[0]
    c.arbitrationCases = [{ playerId: pid, salary: 2_000_000, years: 1, clubFiling: 1_500_000, playerFiling: 2_500_000, hearingDay: 6, heard: false }]
    expect(career.getOffseason()!.decisions!.find((d) => d.id === 'arbitrationSettle')?.count).toBe(1)
    c.arbitrationCases[0].heard = true
    const after = career.getOffseason()!.decisions!
    expect(after.find((d) => d.id === 'arbitrationSettle')).toBeUndefined()
    expect(after.find((d) => d.id === 'arbitrationAward')?.anchor).toBe('arbitration')
  })

  it('in season there is no desk and no number', () => {
    const data = generateLeague({ seed: 9093 })
    const career = new Career(data, 9093, data.league.teams[4]!)
    expect(career.getDashboard().offseasonDecisions).toBeUndefined()
  })
})

describe('where the desk lives', () => {
  it('in the offseason it is its own item in the rail, right under the inbox, with the draft beside it', () => {
    const nav = buildNav('offseason')
    const i = nav.findIndex((n) => n.id === 'offseason')
    expect(nav[i - 1]?.id).toBe('inbox')
    expect(nav[i]?.screen).toBe('offseason')
    expect(nav[i]?.badge).toBe('offseason')
    expect(nav[i]?.subTabs?.map((t) => t.id)).toEqual(['offseason', 'draft'])
    // One home only: Competitions no longer claims it.
    expect(nav.filter((n) => n.match.includes('offseason')).map((n) => n.id)).toEqual(['offseason'])
  })

  it('in season the rail has no Offseason item, and old deep links still resolve', () => {
    const nav = buildNav('regularSeason')
    expect(nav.some((n) => n.id === 'offseason')).toBe(false)
    expect(nav.find((n) => n.id === 'competitions')?.match).toContain('offseason')
  })
})
