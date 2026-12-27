import { describe, expect, it } from 'vitest'
import { asPlayerId, type GameStream } from '@domain'
import { extractActionCues, FOUL_LOOK } from './choreo'

const A = asPlayerId('a'), B = asPlayerId('b')
const call = (infraction: string) => ({ type: 'penalty', period: 1, t: 104, playT: 104, side: 'home', player: A, drawnBy: B, infraction, minutes: 2, fouled: { playT: 100, pos: { x: 0.2, y: 0.1 }, vel: { x: 20, y: 0 } } })
const cuesOf = (...ev: unknown[]) => extractActionCues(ev as unknown as GameStream)

describe('a foul shows on the man fouled', () => {
  it('at its own moment, for every stick foul', () => {
    for (const [kind, look] of Object.entries(FOUL_LOOK)) {
      const cues = cuesOf(call(kind)), on = cues.filter((c) => c.kind === 'hit' && c.targetId === B)
      expect(on.length, kind).toBe(1)
      expect(on[0]!.absT).toBe(100)
      expect(on[0]!.force!).toBeGreaterThanOrEqual(0.4) // (never the light stagger)
      // hauled back or sent on his way
      expect(Math.sign(on[0]!.push!.x), kind).toBe(-look.back)
      expect(cues.some((c) => c.kind === 'poke' && c.actorId === A)).toBe(true)
    }
  })
  it('once: a check that was the foul is felt, not doubled', () => {
    const hit = { type: 'hit', period: 1, t: 100, playT: 100, by: A, on: B, pos: { x: 0.2, y: 0.1 }, force: 0.2, kind: 'openIce' }
    const on = cuesOf(hit, call('interference')).filter((c) => c.kind === 'hit')
    expect(on.length).toBe(1)
    expect(on[0]!.force!).toBeGreaterThan(0.6)
  })
})
