/**
 * A used pick is gone (owner, 2026-12-06): "i swapped my first with floridas
 * first, drafted with it, but i still see it here available to trade."
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { DraftPick, TeamId } from '@domain'
import { Career } from './career'

type Inner = {
  offseason: { stage: string; draft?: { year: number; order: DraftPick[]; selections: Array<{ overallPick: number; teamId: TeamId; playerId: string }> } } | null
  picks: DraftPick[]
  userTeamId: TeamId
  pickId(p: DraftPick): string
  reconcileUsedPicks(): number
}
const inner = (c: Career): Inner => c as unknown as Inner
const key = (p: DraftPick): string => `${p.year}:${p.round}:${p.originalTeamId as string}`

function atTheDraft(seed: number): Career {
  const data = generateLeague({ seed })
  const c = new Career(data, seed, data.league.teams[0]!)
  for (let i = 0; i < 3000; i++) {
    const d = c.getDashboard()
    if (d.draftPending) return c
    if (d.captainsPending) c.nameCaptainByCoach()
    const gate = c.counterOfferGate()
    if (gate) c.rejectTrade(gate.offerId)
    try { c.step() } catch { c.signEmergencyCover(); c.step() }
  }
  throw new Error('never reached the draft')
}

const reload = (c: Career): Career => Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-12-07'))))

/** Swap the GM's first for another club's first, the way the owner did. */
function swapFirsts(c: Career): { got: DraftPick; gave: DraftPick; partner: TeamId } {
  const { draft } = inner(c).offseason!
  const user = inner(c).userTeamId
  const mine = draft!.order.find((p) => p.round === 1 && p.ownerTeamId === user)!
  const theirs = draft!.order.find((p) => p.round === 1 && p.ownerTeamId !== user && p.overall! > mine.overall!)
    ?? draft!.order.find((p) => p.round === 1 && p.ownerTeamId !== user)!
  const partner = theirs.ownerTeamId
  // Done as a completed deal: the same ledger write a real trade makes.
  const ledger = inner(c).picks
  ledger.find((p) => key(p) === key(mine))!.ownerTeamId = partner
  ledger.find((p) => key(p) === key(theirs))!.ownerTeamId = user
  return { got: theirs, gave: mine, partner }
}

describe('a used pick is gone everywhere', () => {
  it('drafting with a pick acquired in a swap removes it from the builder, for the GM and for the other club', () => {
    const c = atTheDraft(616)
    const { got, gave, partner } = swapFirsts(c)
    const gotKey = key(got), gaveKey = key(gave)
    const year = inner(c).offseason!.draft!.year
    expect(c.getTrades().myPicks.some((p) => p.year === year && p.round === 1 && p.viaAbbr !== undefined)).toBe(true)
    c.autoDraft()
    const d = inner(c).offseason!.draft!
    expect(d.selections.length).toBe(d.order.length)
    // The swap was honoured: each club picked with the pick it held.
    const slotOf = (k: string): number => d.order.findIndex((p) => key(p) === k)
    expect(d.selections[slotOf(gotKey)]!.teamId).toBe(inner(c).userTeamId)
    expect(d.selections[slotOf(gaveKey)]!.teamId).toBe(partner)
    // Not one pick of this draft is left to trade, on any club's list.
    expect(inner(c).picks.some((p) => p.year === year)).toBe(false)
    const tv = c.getTrades()
    expect(tv.myPicks.some((p) => p.year === year)).toBe(false)
    for (const club of tv.partners) expect(club.picks.some((p) => p.year === year)).toBe(false)
    // Next year's are untouched.
    expect(tv.myPicks.some((p) => p.year === year + 1)).toBe(true)
  })

  it('each pick leaves the ledger as it is made', () => {
    const c = atTheDraft(909)
    const d = inner(c).offseason!.draft!
    const start = inner(c).picks.filter((p) => p.year === d.year).length
    expect(start).toBe(d.order.length)
    for (let i = 0; i < 12; i++) {
      const on = d.order[d.selections.length]!
      if (on.ownerTeamId === inner(c).userTeamId) break
      const k = key(on)
      c.simNextPick()
      expect(inner(c).picks.some((p) => key(p) === k)).toBe(false)
      expect(inner(c).picks.filter((p) => p.year === d.year).length).toBe(d.order.length - d.selections.length)
    }
    expect(d.selections.length).toBeGreaterThan(0)
  })

  it('a pick traded after a save and a load is used by its new owner', () => {
    const c = reload(atTheDraft(616))
    const { got, gave, partner } = swapFirsts(c)
    const gotKey = key(got), gaveKey = key(gave)
    c.autoDraft()
    const d = inner(c).offseason!.draft!
    const slotOf = (k: string): number => d.order.findIndex((p) => key(p) === k)
    expect(d.selections[slotOf(gotKey)]!.teamId).toBe(inner(c).userTeamId)
    expect(d.selections[slotOf(gaveKey)]!.teamId).toBe(partner)
  })

  it('a save that already holds used picks is repaired on load', () => {
    const c = atTheDraft(616)
    const year = inner(c).offseason!.draft!.year
    const stale = inner(c).picks.filter((p) => p.year === year).map((p) => ({ ...p }))
    c.autoDraft()
    // Rebuild the broken state a pre-fix save carries: the draft made, the
    // picks still in the ledger; then a few days into the summer.
    inner(c).picks.push(...stale)
    expect(c.getTrades().myPicks.some((p) => p.year === year)).toBe(true)
    const healed = reload(c)
    expect(inner(healed).picks.some((p) => p.year === year)).toBe(false)
    expect(healed.getTrades().myPicks.some((p) => p.year === year)).toBe(false)
    // Idempotent, and a healthy save is left alone.
    expect(inner(healed).reconcileUsedPicks()).toBe(0)
    const next = inner(healed).picks.length
    expect(inner(reload(healed)).picks.length).toBe(next)
  })

  it('a save taken mid-draft keeps the picks still to be made and drops the ones used', () => {
    const c = atTheDraft(909)
    const d = inner(c).offseason!.draft!
    for (let i = 0; i < 6 && d.order[d.selections.length]!.ownerTeamId !== inner(c).userTeamId; i++) c.simNextPick()
    const made = d.selections.length
    const usedKeys = d.order.slice(0, made).map(key)
    // A pre-fix save: the used picks are still in the ledger.
    inner(c).picks.push(...d.order.slice(0, made).map((p) => ({ ...p })))
    const healed = reload(c)
    const left = inner(healed).picks.filter((p) => p.year === d.year)
    expect(left.length).toBe(d.order.length - made)
    for (const k of usedKeys) expect(left.some((p) => key(p) === k)).toBe(false)
    // The order and the ledger are one set of objects again.
    const d2 = inner(healed).offseason!.draft!
    for (let i = made; i < d2.order.length; i++) expect(inner(healed).picks).toContain(d2.order[i])
  })
})
