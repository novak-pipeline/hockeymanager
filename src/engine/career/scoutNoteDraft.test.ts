/** A find on another club's books is never written up as a draft pick (Carolina's Brisebois, look-around 2026-12-22). */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { SCOUT_NOTE_POOL } from '@engine/story/inboxBeats'
import { Career } from './career'

describe('scout notes on signed kids', () => {
  it('never talk about drafting a man who already belongs to a club', () => {
    const data = generateLeague({ seed: 424242 })
    const c = new Career(data, 424242, data.league.teams[12]!) as unknown as {
      evaluateForRecommendation(p: Player, day: number): { reason: string } | null
    }
    const drafty = SCOUT_NOTE_POOL.filter((v) => v.conditions?.['draft']).map((v) => v.text.split('{')[0]!)
    let n = 0
    for (const id of data.league.teams) {
      const t = data.teams.get(id)!
      const ids = [...t.roster, ...(t.affiliateId ? data.teams.get(t.affiliateId)?.roster ?? [] : [])]
      for (const pid of ids) {
        const r = c.evaluateForRecommendation(data.players.get(pid)!, 40)
        if (!r) continue
        n++
        for (const d of drafty) expect(r.reason.startsWith(d), r.reason).toBe(false)
      }
    }
    expect(n).toBeGreaterThan(5)
  })
})
