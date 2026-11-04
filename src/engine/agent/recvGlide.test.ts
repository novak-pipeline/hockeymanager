/**
 * W3 S10 (VT21): a received puck slides onto the blade round the receiver,
 * with him, never through his skates. The S9b exit period's whole-period
 * judge found 14-20 "skated through" a period, most of them this slide: a
 * puck taken from behind a man skating ~22 ft/s closed on him in the rink
 * frame at ~8 ft/s and crossed his skates for ~0.6 s at 30 ft/s.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { bladePoint, makeBody, PUCK_BODY, type Puck } from './physics'
import { recvGlide } from './agentSim'

const data = generateLeague({ seed: 99 })
const player = [...data.players.values()][0]!

function slide(relative: boolean, from: { x: number; y: number }, v = 22): { minD: number; t: number } {
  const c = makeBody(player, 0, 0, 1)
  c.vx = v
  c.vy = 0
  c.hx = 1
  c.hy = 0
  const puck: Puck = { x: from.x, y: from.y, z: 0, vx: v + 5, vy: 0, vz: 0, carrier: null }
  const dt = 0.05
  let minD = Infinity
  let t = 0
  for (; t < 2; t += dt) {
    c.x += c.vx * dt
    const bp = bladePoint(c, t, 0)
    const done = recvGlide(c, bp, puck, dt, relative)
    minD = Math.min(minD, Math.hypot(puck.x - c.x, puck.y - c.y))
    puck.vx = c.vx
    puck.vy = c.vy
    if (done) break
  }
  return { minD, t }
}

describe('recvGlide', () => {
  it('takes a puck from behind round his skates, in a fraction of a second', () => {
    for (const from of [{ x: -3, y: 0.2 }, { x: -4, y: -0.5 }, { x: -2, y: 1 }]) {
      const after = slide(true, from)
      expect(after.minD).toBeGreaterThan(PUCK_BODY.skateR)
      expect(after.t).toBeLessThan(0.35)
      // (the S9b slide: through the skates, and slow)
      const before = slide(false, from)
      expect(before.minD).toBeLessThan(PUCK_BODY.skateR)
      expect(before.t).toBeGreaterThan(after.t)
    }
  })
  it('a puck already beside the blade just settles on it', () => {
    const r = slide(true, { x: 2.5, y: 1.2 })
    expect(r.t).toBeLessThan(0.15)
  })
})
