/**
 * A ceiling re-read is news only when the projection in words changes. The
 * tracker fires when the star read moves, but the mail reports the role, so a
 * half-star wobble used to send "New projection for Tristan Luneau: a
 * third-pair defenceman" twice, months apart, with nothing new in it
 * (bug hunt 2026-12-13).
 */
import { describe, expect, it, vi } from 'vitest'
import { generateLeague } from '@data/generate'

const target = { id: '' }
vi.mock('./opinionTracker', async (orig) => {
  const actual = await orig<typeof import('./opinionTracker')>()
  return {
    ...actual,
    // Every checkpoint, the scouts "raise" the same young man's ceiling.
    recordOpinions: (...args: Parameters<typeof actual.recordOpinions>) => {
      actual.recordOpinions(...args)
      return target.id ? [{ playerId: target.id, ownOrg: true, direction: 'up' as const, note: 'raised-ceiling' }] : []
    },
  }
})

const { Career } = await import('./career')

describe('ceiling mail says something new', () => {
  it('a second "raised ceiling" with the same projection in words is not mailed again', () => {
    const data = generateLeague({ seed: 4471 })
    const c = new Career(data, 4471, data.league.teams[5]!)
    const kid = c.getSquad().rows.filter((r) => r.age <= 23).sort((a, b) => a.age - b.age)[0]!
    target.id = kid.playerId
    for (let i = 0; i < 400 && c.getDashboard().day < 50; i++) {
      if (c.getDashboard().captainsPending) c.nameCaptainByCoach()
      c.step()
    }
    const mails = c.getInbox().items.filter((n) => n.category === 'scouting' && n.playerId === kid.playerId)
    // Day 15, 30 and 45 all reported a rise; his projection in words never changed.
    expect(mails.length).toBe(1)
  }, 300_000)
})
