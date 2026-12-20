/**
 * QoL "Remind me": the GM files a mail away for N days. It reads as read until
 * then, and on that day comes back unread at the top of the inbox — not filed
 * straight back by the shelf-life rule.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

describe('inbox remind me', () => {
  it('a reminded mail disappears from unread and returns unread on top after the days pass', () => {
    const data = generateLeague({ seed: 31 })
    const c = new Career(data, 31, data.league.teams[1]!)
    const me = data.league.teams[1]! as unknown as string
    const inner = c as unknown as { pushNews(cat: string, h: string, b: string, o: { teamId: string; salience: number }): { id: string } }
    const id = inner.pushNews('contract', 'Agent wants an answer on the extension', 'Call him back.', { teamId: me, salience: 80 }).id
    c.remindNews(id, 3)
    const before = c.getInbox().items.find((n) => n.id === id)
    expect(before?.read ?? true).toBe(true)
    c.advance(6)
    const after = c.getInbox().items
    const back = after.find((n) => n.id === id)!
    expect(back).toBeDefined()
    expect(back.read).toBe(false)
    expect(after.findIndex((n) => n.id === id)).toBeLessThan(3)
  })
})

describe('inbox needs me', () => {
  it('lists unread mail that asks the GM to act, not league colour', () => {
    const data = generateLeague({ seed: 31 })
    const c = new Career(data, 31, data.league.teams[1]!)
    const me = data.league.teams[1]! as unknown as string
    const other = data.league.teams[4]! as unknown as string
    const inner = c as unknown as { pushNews(cat: string, h: string, b: string, o: { teamId: string; salience: number }): { id: string } }
    const mine = inner.pushNews('contract', 'Your centre wants to talk extension', 'Call his agent.', { teamId: me, salience: 60 }).id
    const theirs = inner.pushNews('contract', 'Rival club signs a depth winger', 'Two years.', { teamId: other, salience: 20 }).id
    const ids = c.getInbox().needsMe ?? []
    expect(ids).toContain(mine)
    expect(ids).not.toContain(theirs)
    c.markNewsRead([mine])
    expect(c.getInbox().needsMe ?? []).not.toContain(mine)
  })
})
