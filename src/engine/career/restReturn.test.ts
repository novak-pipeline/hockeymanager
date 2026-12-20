/**
 * Load management: the "rested and ready" note was one fixed sentence, sent
 * every time a rest ended — six times verbatim in a season when the staff kept
 * resting the same man (bug hunt 2026-12-13). Now a pool, with the length of
 * the rest in it.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

describe('back from load management', () => {
  it('two returns of the same man read differently and say how long he sat', () => {
    const data = generateLeague({ seed: 808 })
    const c = new Career(data, 808, data.league.teams[4]!)
    for (let i = 0; i < 400 && c.getDashboard().day < 5; i++) {
      if (c.getDashboard().captainsPending) c.nameCaptainByCoach()
      c.step()
    }
    const inner = c as unknown as { data: { players: Map<string, { fatigue: number; resting?: boolean; name: string }> } }
    const row = c.getSquad().rows.find((r) => r.position !== 'G' && !r.injury)!
    const p = inner.data.players.get(row.playerId)!
    for (let round = 0; round < 2; round++) {
      p.fatigue = 60
      expect(c.restPlayer(row.playerId).resting).toBe(true)
      for (let i = 0; i < 60 && p.resting; i++) c.step()
      expect(p.resting).toBeFalsy()
    }
    const notes = c.getInbox().items.filter((n) => n.playerId === row.playerId && n.category === 'injury')
    expect(notes).toHaveLength(2)
    expect(notes[0]!.body).not.toBe(notes[1]!.body)
    for (const n of notes) expect(n.body).toMatch(/one game|\d+ games|a few days/)
  }, 300_000)
})
