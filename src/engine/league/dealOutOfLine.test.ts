import { describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { dealOutOfLine } from './aiMarket'
import { playerValue } from './trades'
import { makePlayer } from './trades.test.fixtures'

const star = makePlayer('star', 84, { age: 25, position: 'C' })
const twin = makePlayer('twin', 84, { age: 25, position: 'C' })
const plug = makePlayer('plug', 60, { age: 31, position: 'C' })
const players = new Map<PlayerId, Player>([star, twin, plug].map((p) => [p.id, p]))
const deal = (out: Player, back: Player, shape = 'hockey') =>
  ({ shape, playerIds: [out.id], buyerPlayerIds: [back.id], prospectIds: [], picks: [], sellerPicks: [] }) as never

describe('an agreed deal is priced again when it closes', () => {
  it('stands while the two sides are close, dies when one has run away', () => {
    expect(playerValue(star)).toBeGreaterThan(playerValue(plug) * 3)
    expect(dealOutOfLine(deal(star, twin), players, 2026)).toBe(false)
    expect(dealOutOfLine(deal(star, plug), players, 2026)).toBe(true)
  })
  it('leaves cap dumps to their own rules', () => {
    expect(dealOutOfLine(deal(star, plug, 'capDump'), players, 2026)).toBe(false)
  })
})
