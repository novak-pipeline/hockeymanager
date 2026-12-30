import { describe, expect, it } from 'vitest'
import { CLEAR, newPress, newTurnIn, pastHim, PRESS, stepJab, stepPress, stepTurnIn, TURN_IN, type PressInput } from './pressStick'

const near: PressInput = { can: true, manFt: 6, x: -2, z: 5, backward: 0 }
const run = (s: ReturnType<typeof newPress>, i: PressInput, secs: number, each?: () => void): void => {
  for (let k = 0; k < secs * 60; k++) { stepPress(s, i, 1 / 60); each?.() }
}

describe('a defender plays the puck with his stick', () => {
  it('goes to a puck on either side of him, and stops short of it', () => {
    for (const x of [-2, 2]) {
      const s = newPress()
      run(s, { ...near, x }, 1)
      expect(s.w[0]).toBeGreaterThan(0.97)
      expect(Math.sign(s.x[0])).toBe(Math.sign(x))
      expect(Math.hypot(x, near.z) - Math.hypot(s.x[0], s.z[0])).toBeCloseTo(PRESS.shortFt, 2)
    }
  })
  it('never snaps: at least 0.15 s from nothing to nine tenths, and back', () => {
    const s = newPress()
    let up = 0, down = 0
    run(s, near, 1, () => { if (s.w[0] < 0.9) up++ })
    run(s, { ...near, can: false }, 1, () => { if (s.w[0] > 0.1) down++ })
    expect(up / 60).toBeGreaterThan(0.15)
    expect(down / 60).toBeGreaterThan(0.15)
    expect(s.w[0]).toBeLessThan(0.03)
  })
  it('leaves it alone when the man is far, the puck is behind him or his own side has it', () => {
    for (const i of [{ ...near, manFt: 14 }, { ...near, x: 1, z: -5 }, { ...near, can: false }]) {
      const s = newPress()
      run(s, i, 1)
      expect(s.w[0]).toBe(0)
    }
  })
  it('does not flicker at the edge of the distance', () => {
    const s = newPress()
    let flips = 0, was = false
    for (let k = 0; k < 240; k++) {
      stepPress(s, { ...near, manFt: 10.8 + Math.sin(k / 5) }, 1 / 60)
      if (s.on !== was) flips++
      was = s.on
    }
    expect(flips).toBeLessThanOrEqual(1)
  })
})

describe('the jab', () => {
  const run = (secs: number, at: (t: number) => { x: number; z: number }): { t: number; j: number }[] => {
    const s = newPress(), out: { t: number; j: number }[] = []
    for (let t = 0; t < secs; t += 1 / 60) {
      stepPress(s, { can: true, manFt: 7, backward: 0, ...at(t) }, t === 0 ? 0 : 1 / 60)
      out.push({ t, j: stepJab(s, { can: true, own: 0.4 }, t === 0 ? 0 : 1 / 60) })
    }
    return out
  }
  it('has both hands on the stick most of the time, and pokes now and then', () => {
    const q = run(12, () => ({ x: 0, z: 7 })), one = q.filter((v) => v.j > 0.3).length / q.length
    expect(Math.max(...q.map((v) => v.j))).toBeGreaterThan(0.9)
    expect(one).toBeGreaterThan(0.15)
    expect(one).toBeLessThan(0.4)
  })
  it('goes out and comes back over more than a tenth of a second', () => {
    const q = run(6, () => ({ x: 0, z: 7 }))
    for (let i = 1; i < q.length; i++) expect(Math.abs(q[i]!.j - q[i - 1]!.j)).toBeLessThan(0.13)
  })
  it('pokes round the man when his body hides the puck, and is still two-handed most of the time', () => {
    const go = (lunge: boolean): { pokes: number; one: number; body: number } => {
      const s = newPress(); let pokes = 0, was = 0, one = 0, n = 0, body = 0
      for (let t = 0; t < 12; t += 1 / 60) {
        const dt = t === 0 ? 0 : 1 / 60
        stepPress(s, { can: true, manFt: 3.5, backward: 0, x: 0.3, z: 7, manX: 0.2, manZ: 3.5 }, dt)
        const j = stepJab(s, { can: true, own: 0.4, lunge }, dt)
        if (was <= 0.4 && j > 0.4) pokes++
        was = j; n++; if (j > 0.3) one++
        body = Math.max(body, s.lunge[0])
      }
      return { pokes, one: one / n, body }
    }
    const on = go(true), off = go(false)
    expect(on.pokes).toBeGreaterThan(off.pokes)
    expect(on.one).toBeLessThan(0.5)
    expect(on.body).toBeGreaterThan(0.6)
    expect(off.body).toBe(0)
  })
  it('never pokes at a puck behind him or at his feet', () => {
    expect(Math.max(...run(4, () => ({ x: 6, z: -1 })).map((v) => v.j))).toBe(0)
    expect(Math.max(...run(4, () => ({ x: 0.5, z: 3 })).map((v) => v.j))).toBe(0)
  })
})

describe('the man between him and the puck', () => {
  it('goes past him on the side the puck is, never through him', () => {
    for (const x of [-0.6, 0.6]) {
      const q = pastHim(x, 8, 0, 4, 0)
      expect(Math.sign(q.x)).toBe(Math.sign(x))
      expect(4 * Math.abs(q.x) / Math.hypot(q.x, q.z)).toBeCloseTo(CLEAR, 1)
    }
  })
  it('leaves an open puck alone, and does not change sides for a puck that is handled behind him', () => {
    expect(pastHim(4, 5, 0, 4, 0)).toEqual({ x: 4, z: 5, side: 0 })
    expect(pastHim(-0.3, 8, 0, 4, 1).side).toBe(1)
    expect(pastHim(-2, 8, 0, 4, 1).side).toBe(-1)
  })
})

describe('beside the man with the puck he turns to it', () => {
  const run = (off: (a: number, t: number) => number, o: { manFt?: number; speedFt?: number; can?: boolean } = {}, s = 1.5) => {
    const st = newTurnIn(), A: number[] = []
    for (let t = 0; t < s; t += 1 / 60) A.push(stepTurnIn(st, { can: true, manFt: 4, speedFt: 3, off: off(st.a[0], t), later: () => 0, ...o }, 1 / 60))
    return A
  }
  it('with his back to it he comes round, one way, without a snap', () => {
    // (the puck wanders to both sides of straight behind him)
    const A = run((_a, t) => (Math.sin(t * 9) >= 0 ? 3.05 : -3.05))
    expect(A[A.length - 1]!).toBeGreaterThan(2.4)
    expect(Math.min(...A)).toBeGreaterThanOrEqual(-1e-6)
    for (let i = 1; i < A.length; i++) expect(Math.abs(A[i]! - A[i - 1]!)).toBeLessThan(0.15)
  })
  it('goes round the way the engine is about to turn him', () => {
    const st = newTurnIn()
    let a = 0
    for (let t = 0; t < 1; t += 1 / 60) a = stepTurnIn(st, { can: true, manFt: 4, speedFt: 3, off: 3, later: () => -1 }, 1 / 60)
    expect(a).toBeLessThan(0)
  })
  it('leaves him as the engine has him when he looks at it, is at speed, is far off or may not', () => {
    for (const A of [run(() => 0.8), run(() => 2, { speedFt: 14 }), run(() => 2, { manFt: 14 }), run(() => 2, { can: false })]) expect(Math.max(...A.map(Math.abs))).toBe(0)
    expect(TURN_IN.leave).toBeLessThan(TURN_IN.rad[1])
  })
})
