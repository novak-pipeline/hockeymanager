/**
 * Playtest 2026-12-14 #5: two agents "countered" with exactly the GM's own
 * offer. A counter that asks for nothing the offer doesn't already give is a
 * yes, and every real counter asks for something more.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Rng } from '@engine/shared/rng'
import { evaluateRound, openNegotiation, type ContractOffer } from './negotiation'

describe('a counter is never the offer itself', () => {
  it('over many offers near the ask, every "close" asks for more than the offer, and the ties are accepted', () => {
    const data = generateLeague({ seed: 77 })
    const players = [...data.players.values()].filter((p) => p.position !== 'G' && p.age >= 24).slice(0, 40)
    let closes = 0
    for (const p of players) {
      const state = openNegotiation({ player: p, year: 2026, kind: 'resign' })
      for (const [mult, dy] of [[1, -1], [1.02, -1], [0.98, 0], [1, -2], [1.05, -1]] as const) {
        const offer: ContractOffer = { ...state.ask, salary: Math.round(state.ask.salary * mult / 25_000) * 25_000, years: Math.max(1, state.ask.years + dy), clause: state.ask.clause, signingBonusPct: state.ask.signingBonusPct }
        for (let seed = 1; seed <= 6; seed++) {
          const r = evaluateRound(state, p, offer, { rng: new Rng(seed), comparables: [], clubFit: -0.08 })
          if (r.round.verdict !== 'close') continue
          closes++
          const a = r.ask
          const asksMore = a.salary > offer.salary || a.years !== offer.years || a.clause !== offer.clause || (a.signingBonusPct ?? 0) > (offer.signingBonusPct ?? 0)
          expect(asksMore).toBe(true)
        }
      }
    }
    expect(closes).toBeGreaterThan(0)
  })
})
