import { describe, expect, it } from 'vitest'
import { JANK, JankTracker, secondDiff, switchLabel, switches, type JankCtx, type JankFrame, type Vec3 } from './jankMeter'

const ctx = (o: Partial<JankCtx> = {}): JankCtx => ({ clips: ['hold_two'], base: ['hold_two'], grip: 'relaxed', mode: 'play', ragdoll: false, fight: false, tie: false, lap: false, gripBlend: false, mirror: false, goalie: false, ...o })
const DT = 1 / 60

/** A skater gliding straight at 20 ft/s whose hand follows `hand(i)` (ft, root frame). */
function run(tr: JankTracker, n: number, hand: (i: number) => Vec3, c: (i: number) => JankCtx = () => ctx(), id = 'a'): void {
  for (let i = 0; i < n; i++) {
    const f: JankFrame = { id, t: i * DT, dt: DT, local: { hand_R: hand(i), head: [0, 5.5, 0] }, root: [i * DT * 20, 0, 0], yaw: 0, ctx: c(i) }
    tr.feed(f)
  }
}

describe('jankMeter', () => {
  it('second difference is zero on a straight line at constant speed', () => {
    expect(secondDiff([0, 0, 0], [1, 2, 3], [2, 4, 6])).toBeCloseTo(0)
  })

  it('a smooth swing reads no spikes; a one-frame jump reads one, put down to the clip playing', () => {
    const smooth = new JankTracker()
    run(smooth, 240, (i) => [0.3 * Math.sin(i * DT * 2 * Math.PI * 1.2), 3, 1])
    expect(smooth.scoreSpikes).toBe(0)
    expect(smooth.steady.frames).toBeGreaterThan(100)
    const pop = new JankTracker()
    run(pop, 120, (i) => [i >= 60 ? 0.5 : 0, 3, 1], (i) => ctx(i > 10 ? { clips: ['hold_two', 'pass'] } : {}))
    // the jump starts and stops: two over-threshold frames back to back would merge; these are 2 frames apart
    expect(pop.scoreSpikes).toBeGreaterThanOrEqual(1)
    const rep = pop.report()
    expect(rep.causes[0]!.cause).toBe('in pass')
  })

  it('a pose jump right after a clip starts is the switch, with its pop in cm', () => {
    const tr = new JankTracker()
    run(tr, 90, (i) => [i >= 31 ? 0.5 : 0, 3, 1], (i) => ctx(i >= 30 ? { clips: ['hold_two', 'shot_wrist'] } : {}))
    tr.flush()
    const r = tr.report()
    expect(r.causes[0]!.cause).toBe('switch +shot_wrist')
    const t = r.transitions.find((x) => x.switch === '+shot_wrist')!
    expect(t.n).toBe(1)
    expect(t.popMaxCm).toBeCloseTo(0.5 * 30.48, 1)
  })

  it('the ragdoll owns what happens while it is on', () => {
    const tr = new JankTracker()
    run(tr, 60, (i) => [i === 40 ? 0.5 : 0, 3, 1], (i) => ctx({ ragdoll: i >= 20 }))
    expect(tr.report().causes.find((c) => c.spikes > 0)!.cause).toBe('ragdoll')
  })

  it('a gap or a seek resets a rig (no spike across it)', () => {
    const tr = new JankTracker()
    run(tr, 30, () => [0, 3, 1])
    tr.feed({ id: 'a', t: 10, dt: DT, local: { hand_R: [5, 3, 1] }, root: [0, 0, 0], yaw: 0, ctx: ctx() })
    tr.feed({ id: 'a', t: 10 + DT, dt: DT, local: { hand_R: [5, 3, 1] }, root: [0, 0, 0], yaw: 0, ctx: ctx() })
    expect(tr.scoreSpikes).toBe(0)
  })

  it('labels switches and folds a covered clip dropping out', () => {
    expect(switches(ctx(), ctx({ clips: ['hold_two', 'pass'], grip: 'carry' }))).toEqual(['+pass', 'grip relaxed>carry'])
    expect(switchLabel(['-hold_two', '+hold_carry'])).toBe('+hold_carry')
    expect(switchLabel(['-pass'])).toBe('-pass')
  })

  it('counts skid across the blade and a still skate sliding', () => {
    const tr = new JankTracker()
    for (let i = 0; i < 10; i++) {
      const foot = (x: number) => ({ p: [x, 0.3, 0] as Vec3, hx: 0, hz: 1, onIce: true })
      // the body stands still; the skate slides sideways (across a blade pointing +z) at 6 ft/s
      tr.feed({ id: 'b', t: i * DT, dt: DT, local: {}, root: [0, 0, 0], yaw: 0, ctx: ctx(), feet: { L: foot(i * DT * 6), R: foot(0) } })
    }
    const c = tr.report().causes[0]!
    expect(c.skidPct).toBeCloseTo(50, 0)
    expect(c.slidePct).toBeCloseTo(50, 0)
    expect(JANK.skidFt).toBeLessThan(6)
  })
})
