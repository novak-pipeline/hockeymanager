/**
 * Playtest 2026-12-14 #3: an 85-rated 23-year-old defenceman left on a rival's
 * offer sheet two Continues after it landed, with no stop in between ("an
 * unanswered sheet decides itself"). A decision that size holds the summer:
 * at the end of the match window the calendar stops until the GM matches or
 * lets him go, with the staff's call and the compensation in front of him.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { Career } from './career'
import { routeContinue } from './beatGates'

/* eslint-disable @typescript-eslint/no-explicit-any */
function sheeted(): { career: Career; c: any; rfa: Player } {
  const data = generateLeague({ seed: 1219 })
  const career = new Career(data, 1219, data.league.teams[0]!)
  career.startAtOffseason()
  const c = career as any
  c.devCampPending = false
  const roster: Player[] = c.userTeam.roster.map((id: unknown) => c.data.players.get(id))
  const rfa = roster.filter((p) => p.position === 'D').sort((a, b) => b.contract.salary - a.contract.salary)[0]!
  rfa.age = 23
  rfa.stats = []
  rfa.contract.yearsRemaining = 0
  c.openResignList()
  const rival = data.league.teams[5]!
  // Window day 1 (the first wave of real sheets lands then), then a sheet
  // whose match window closes on day 3.
  career.advanceOffseason()
  expect(c.offseason.resignDay).toBe(1)
  c.offerSheets = c.offerSheets.filter((s: any) => s.playerId !== rfa.id)
  c.offerSheets.push({ playerId: rfa.id as string, fromTeamId: rival as string, salary: 6_000_000, years: 5, decideDay: 3 })
  return { career, c, rfa }
}

describe('an offer sheet on your RFA holds the summer (playtest #3)', () => {
  it('the calendar stops at the end of the window, and Continue routes to the offseason desk', () => {
    const { career, c, rfa } = sheeted()
    expect(c.offseason.stage).toBe('resign')
    expect(career.offerSheetGate()).toBeNull() // window day 1: two days to go
    expect(career.advanceOffseason()).toBe(true) // day 2
    const gate = career.offerSheetGate()
    expect(gate?.playerId).toBe(rfa.id)
    // Pressing on does not move the summer and does not lose the player.
    expect(career.advanceOffseason()).toBe(false)
    expect(career.advance(5)).toBe(0)
    expect(c.userTeam.roster).toContain(rfa.id)
    const dash = career.getDashboard()
    expect(dash.offerSheetGate).toMatch(/offer sheet/)
    const route = routeContinue({ dashboard: dash as any, screen: 'home', lastRoute: null })
    expect(route).toMatchObject({ kind: 'hardGate', screen: 'offseason' })
  })

  it('the desk shows the compensation and the staff call', () => {
    const { career } = sheeted()
    const row = career.getOffseason()!.offerSheets![0]!
    expect(row.compLabel).toMatch(/a (1st|2nd|3rd)/)
    expect(row.advice?.call).toMatch(/^(match|decline)$/)
    expect(row.advice?.line.length).toBeGreaterThan(20)
    // Never a raw rating or a percent (4d): the words say what he is.
    expect(row.advice!.line.replace(/\$[\d.]+M|\bat \d\d\b|July 1|\b(1st|2nd|3rd)\b/g, '')).not.toMatch(/\b\d{2}\b|%/)
  })

  it('answering clears the gate and the summer moves again', () => {
    const { career, c, rfa } = sheeted()
    career.advanceOffseason()
    expect(career.offerSheetGate()).not.toBeNull()
    const r = career.declineOfferSheet(rfa.id as string)
    expect(r.ok).toBe(true)
    expect(career.offerSheetGate()).toBeNull()
    expect(c.userTeam.roster).not.toContain(rfa.id)
    expect(career.advanceOffseason()).toBe(true)
  })
})
