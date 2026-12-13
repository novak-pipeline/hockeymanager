/**
 * A mail about a man the world does not hold (a seeded historical Hall
 * candidate, a forgotten retiree) must not offer "View player profile": the
 * button opened a profile that could not load (bug hunt 2026-12-13: "One name
 * from the selection committee: Quinn Aalto").
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

describe('inbox links only to players who exist', () => {
  it('drops the player link from a mail about a man not in the world, keeps it for a real one', () => {
    const data = generateLeague({ seed: 31 })
    const c = new Career(data, 31, data.league.teams[1]!)
    const real = c.getSquad().rows[0]!
    const inner = c as unknown as { pushNews(cat: string, h: string, b: string, o: { playerId: string; salience: number }): unknown }
    inner.pushNews('award', 'One name from the selection committee: A Ghost', 'Elected.', { playerId: 'legend-ghost-1', salience: 90 })
    inner.pushNews('award', `A word on ${real.name}`, 'Real.', { playerId: real.playerId, salience: 90 })
    const inbox = c.getInbox()
    const ghost = inbox.items.find((n) => n.headline.includes('A Ghost'))!
    const live = inbox.items.find((n) => n.headline.includes(real.name))!
    expect(ghost.playerId).toBeUndefined()
    expect(live.playerId).toBe(real.playerId)
    // The stored mail itself is untouched.
    expect(c.getInbox().items.find((n) => n.headline.includes('A Ghost'))!.body).toBe('Elected.')
  })
})
