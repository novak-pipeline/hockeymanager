/**
 * Playtest 2026-12-14 #2: the June cap figure counted the contracts the GM was
 * trying to re-sign. The desk said $9M of room when he had $40M, and a re-sign
 * that fit next season's books was refused ("does not fit under your cap").
 * From the end of the season the GM's books are NEXT season's: a deal that has
 * run out is off them, on every display and in every gate.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { capUsedFor, capHitFor } from '@engine/league/contracts'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
function summerWithBigExpiries(): { career: Career; c: any; expiring: Player[]; room: number } {
  const data = generateLeague({ seed: 7171 })
  const career = new Career(data, 7171, data.league.teams[0]!)
  career.startAtOffseason()
  const c = career as any
  const roster: Player[] = c.userTeam.roster.map((id: unknown) => c.data.players.get(id))
  // Three skaters on the last year of big deals (contracts ran out with the season).
  const expiring = roster.filter((p) => p.position !== 'G').slice(0, 3)
  for (const p of expiring) { p.contract.yearsRemaining = 0; p.contract.salary = 9_000_000; p.age = 29; p.contract.noTradeClause = false }
  c.openResignList()
  // Settle anything a first read tidies (league-minimum deals and the like).
  career.getSquad(); career.getFinances(); career.getOffseason(); career.getDashboard()
  // Fill this season's books to the ceiling with the expiring money on them.
  const cap = c.userTeam.finances.salaryCap
  const used = capUsedFor(c.userTeam, c.data.players)
  const filler = roster.find((p) => !expiring.includes(p) && p.position !== 'G' && p.contract.yearsRemaining > 0)!
  if (used < cap) filler.contract.salary += cap - used - 500_000
  const room = cap - capUsedFor(c.userTeam, c.data.players)
  return { career, c, expiring, room }
}

describe('summer cap books (playtest #2)', () => {
  it('capHitFor: an expired deal weighs nothing on next season\'s books, and everything on this season\'s', () => {
    const p = { contract: { salary: 5_000_000, yearsRemaining: 0 } } as unknown as Player
    expect(capHitFor(p)).toBe(5_000_000)
    expect(capHitFor(p, 2030)).toBe(0)
    const q = { contract: { salary: 5_000_000, yearsRemaining: 2, retainedByOthers: 1_000_000 } } as unknown as Player
    expect(capHitFor(q, 2030)).toBe(4_000_000)
  })

  it('every summer display reads next season\'s books, with this season\'s beside it', () => {
    const { career, expiring, room } = summerWithBigExpiries()
    expect(room).toBeLessThan(1_000_000)
    const expiringMoney = expiring.reduce((s, p) => s + p.contract.salary, 0)
    const squad = career.getSquad()
    expect(squad.capUsedThisSeason).toBeDefined()
    expect(squad.capUsedThisSeason! - squad.capUsed).toBe(expiringMoney)
    const fin = career.getFinances()
    expect(fin.capUsedThisSeason! - fin.capUsed).toBe(expiringMoney)
    expect(fin.capSpace).toBe(fin.salaryCap - fin.capUsed)
    expect(fin.capSpace).toBeGreaterThan(10_000_000)
    const os = career.getOffseason()!
    expect(os.capUsedThisSeason! - os.capUsed).toBe(expiringMoney)
    const dash = career.getDashboard()
    expect(dash.capUsed).toBe(fin.capUsed)
  })

  it('a re-sign that fits next season\'s books is not refused for the money that ran out', () => {
    const { career, expiring } = summerWithBigExpiries()
    const p = expiring[0]!
    // A raise he could never fit under this season's (full) books.
    const r = career.submitResignOffer(p.id as string, 10_000_000, 3)
    expect(r.message).not.toMatch(/does not fit/)
    expect(r.ok).toBe(true)
  })

  it('in season, the books are this season\'s (no change)', () => {
    const data = generateLeague({ seed: 7172 })
    const career = new Career(data, 7172, data.league.teams[0]!)
    const c = career as any
    expect(career.getSquad().capUsed).toBe(capUsedFor(c.userTeam, c.data.players))
    expect(career.getSquad().capUsedThisSeason).toBeUndefined()
  })
})
