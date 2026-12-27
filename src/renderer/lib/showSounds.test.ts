/** The shows' sounds keep to the picture: out with the lights, silent for the anthem, quiet for handshakes. */
import { describe, expect, it } from 'vitest'
import { SHOW_SECS, runningOrder } from '../../render2d/broadcast/pregameScript'
import { planAfterSound, planShowSound } from './showSounds'

describe('the pregame show', () => {
  const order = runningOrder('full', false, 7), s = planShowSound(order, 7)
  const part = (n: string) => order.find((p) => p.name === n)!
  it('the lamps go out where the light show starts', () => {
    expect(s.cues.find((c) => c.key === 'lights_out')!.at).toBeCloseTo(part('lights').from, 0)
  })
  it('nobody makes a sound in the anthem, and the building erupts after it', () => {
    const [intros, anthem] = SHOW_SECS.full.ceremony!, from = part('ceremony').from + intros, to = from + anthem
    expect(s.cues.filter((c) => c.at > from && c.at < to - 0.2)).toEqual([])
    expect(s.mood(from + anthem / 2).hush).toBeGreaterThan(0.95)
    expect(s.mood(from + anthem / 2).up).toBeLessThan(0.05)
    expect(s.cues.some((c) => c.key === 'crowd_roar' && Math.abs(c.at - to) < 0.5)).toBe(true)
    expect(s.mood(to + 1).up).toBeGreaterThan(0.5)
  })
  it('every way of watching gets one, every cue inside it, the same for the same night', () => {
    for (const l of ['full', 'short', 'key'] as const) for (const rookie of [true, false]) for (const banner of [true, false]) {
      const o = runningOrder(l, rookie, 3, banner), end = o[o.length - 1]!.to, p = planShowSound(o, 3)
      expect(p.cues.length).toBeGreaterThan(0)
      for (const c of p.cues) { expect(c.at).toBeGreaterThanOrEqual(0); expect(c.at).toBeLessThan(end) }
      expect(planShowSound(o, 3).cues).toEqual(p.cues)
    }
  })
})

describe('after a series', () => {
  const parts = [{ name: 'mob', from: 0, to: 7 }, { name: 'shake-mid', from: 7, to: 12 }, { name: 'captain', from: 12, to: 19 }]
  it('the Cup at home is the loudest night; on the road only the few who travelled', () => {
    const home = planAfterSound({ parts, homeWon: true, cup: 'won' }, 1), away = planAfterSound({ parts, homeWon: false, cup: 'won' }, 1)
    expect(home.cues.some((c) => c.key === 'horn_goal')).toBe(true)
    expect(home.cues.some((c) => c.key === 'crowd_roar' && c.at > 12)).toBe(true)
    expect(away.cues.some((c) => c.key === 'horn_goal' || c.key === 'crowd_roar')).toBe(false)
    expect(away.cues.some((c) => c.key === 'crowd_away')).toBe(true)
    expect(home.mood(15).up!).toBeGreaterThan(away.mood(15).up! + 0.4)
    // the handshakes are quieter than the lift
    expect(home.mood(9).up!).toBeLessThan(home.mood(15).up! * 0.8)
  })
})
