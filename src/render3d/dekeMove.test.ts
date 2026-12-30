import { describe, expect, it } from 'vitest'
import { approachHandle, approachCarry, approachPush, tryHandle, DEKE_PUCK, dekeBody, dekeFollow, dekeOffset, dekeTarget, dekeWait, lineFree } from './dekeMove'

it('gives each shooter a repeatable tempo and skilled hands more width and speed', () => {
  const sample = (shooter: string, puckControl: number) =>
    Array.from({ length: 241 }, (_, i) => approachHandle({ shooter, puckControl }, 2 + i / 60, 12).sweep)
  const fast = sample('a', 90), slow = sample('a', 45)
  const changes = (a: number[]) => a.filter((x, i) => i && x * a[i - 1]! < 0).length
  expect(fast).toEqual(sample('a', 90))
  expect(fast).not.toEqual(sample('b', 90))
  expect(changes(fast)).toBeGreaterThan(changes(slow))
  expect(changes(fast)).toBeLessThanOrEqual(13)
  expect(Math.max(...fast)).toBeGreaterThan(Math.max(...slow))
})

it('lifts across the puck and settles on the forehand before the finish', () => {
  for (const deke of [undefined, 'forehandBackhand']) {
    const start = deke ? 1 : .78
    const at = (t: number) => approachHandle({ shooter: 'a', ...(deke ? { deke } : {}) }, start + t, 7)
    expect(at(0)).toMatchObject({ weight: 0, face: 0, lift: 0 })
    expect(at(.001).sweep).toBeGreaterThan(0)
    expect(at(.001).weight).toBeLessThan(.001)
    for (let i = 20; i < 350; i++) {
      const h = at(i / 60)
      if (Math.abs(h.face) < .3) expect(h.lift).toBeGreaterThan(.13)
      if (i > 320) expect(Math.abs(h.sweep)).toBeLessThan(.85)
    }
  }
})

it('carries across twice before release and keeps the pull on the backhand', () => {
  const beats = [2.36, 1.78, 1.18, .59, 0].map(t => Math.sign(tryHandle(undefined, t).puck.x))
  expect(beats).toEqual([1, -1, 1, -1, 1])
  expect(tryHandle('forehandBackhand', .8).puck.x).toBeGreaterThan(1)
  expect(tryHandle('forehandBackhand', 0).puck.x).toBeLessThan(-1)
  expect(tryHandle('shoulderFake', .7).body.look).toBeGreaterThan(0)
  expect(tryHandle('shoulderFake', .4).body.look).toBeLessThan(0)
})

it('keeps the sweep ahead of the knees and joins the finish without a jump', () => {
  for (const kind of [undefined, 'forehandBackhand', 'shoulderFake']) {
    const path = Array.from({ length: 251 }, (_, i) => tryHandle(kind, 2.5 - i / 100))
    const xs = path.map(p => p.puck.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(3.5)
    expect(Math.min(...path.map(p => p.puck.z))).toBeGreaterThan(4.5)
    expect(Math.max(...path.map(p => Math.abs(p.body.turn)))).toBeLessThan(.11)
    const before = tryHandle(kind, 1).puck
    const after = tryHandle(kind, .9999).puck
    expect(Math.hypot(before.x - after.x, before.z - after.z)).toBeLessThan(.001)
  }
})

describe('a deke waits for the puck', () => {
  const from = (at: number, to = 99) => (t: number): boolean => t >= at - 1e-6 && t <= to
  it('at its own time when he has had it, later when he is just getting it', () => {
    expect(dekeWait(10, 0.33, from(5))).toEqual({ wait: 0, rush: 1 })
    // (a little late with the puck: he goes faster and is on time)
    const q = dekeWait(10, 0.33, from(9.52))!
    expect(q.wait).toBeLessThan(0.02)
    expect(q.rush).toBeGreaterThan(1)
    expect(q.rush).toBeLessThanOrEqual(DEKE_PUCK.rush)
    const { wait: w, rush } = dekeWait(10, 0.33, from(9.75))!
    expect(10 + w - 0.33 / rush).toBeGreaterThanOrEqual(9.75 + DEKE_PUCK.onBladeS - 1e-6)
    expect(w).toBeLessThanOrEqual(DEKE_PUCK.most)
  })
  it('none when he does not get it, or loses it at once', () => {
    expect(dekeWait(10, 0.33, () => false)).toBeNull()
    expect(dekeWait(10, 0.33, from(12))).toBeNull()
    expect(dekeWait(10, 0.33, from(9.75, 10.1))).toBeNull()
  })
  it('at a blue line the puck keeps to the engine, unless he is free of it', () => {
    expect(lineFree(25)).toBe(0)
    expect(lineFree(-29)).toBe(1)
    expect(dekeFollow(0.5, 0.7, 25, 1)).toBe(1)
  })
})

describe('dekeMove', () => {
  it('each move takes the puck well off its carry spot mid-move and settles back by the end', () => {
    for (const k of ['forehandBackhand', 'toeDrag', 'shoulderFake', 'wide']) {
      let far = 0
      for (let i = 0; i <= 40; i++) { const o = dekeOffset(k, i / 40); far = Math.max(far, Math.hypot(o.dx, o.dz)) }
      expect(far).toBeGreaterThan(0.6)
      const a = dekeOffset(k, 0), z = dekeOffset(k, 1)
      expect(Math.hypot(a.dx, a.dz)).toBeLessThan(0.01)
      expect(Math.hypot(z.dx, z.dz)).toBeLessThan(0.01)
    }
  })
  it('forehand-backhand ends up on the backhand side; wide goes out to the forehand', () => {
    expect(dekeOffset('forehandBackhand', 0.65).dx).toBeLessThan(-1)
    expect(dekeOffset('wide', 0.45).dx).toBeGreaterThan(1.5)
  })
})

describe('deke timing', () => {
  it('turns the eyes first, then the chest and then the edge', () => {
    const early = dekeBody('shoulderFake', 0.32)
    expect(early.look).toBeLessThan(0)
    expect(early.turn).toBeGreaterThan(0)
    const turn = dekeBody('shoulderFake', 0.38)
    expect(turn.turn).toBeLessThan(0)
    expect(turn.shift).toBeGreaterThan(0)
  })
  it('restores the moving carry and both hands, without changing blue-line entry', () => {
    const carry = { x: 1.5, z: 2 }
    for (const kind of ['wide', 'shoulderFake', 'through', 'toeDrag', 'forehandBackhand']) {
      for (const u of [0, 1]) {
        expect(dekeTarget(kind, u, carry).puck).toEqual(carry)
        expect(dekeBody(kind, u).release).toBe(0)
        expect(dekeBody(kind, u).w).toBe(0)
      }
      expect(dekeBody(kind, 0.5).release).toBe(kind === 'wide' ? 1 : 0)
      expect(dekeTarget(kind, 0.5, carry).grip.tuck).toBe(kind === 'through' ? 1 : 0)
    }
    expect(dekeFollow(0.5, 0.7, 25)).toBe(0)
    expect(dekeFollow(0.5, 0.7, -25)).toBe(0)
    expect(dekeFollow(0.5, 0.7, 0)).toBe(1)
  })
})

it('opens hard, eases into the lane, then sets up except for a shot in stride', () => {
  expect(approachPush(5, 6, false)).toBeGreaterThan(approachPush(2, 6, false))
  expect(approachPush(1, 6, false)).toBeGreaterThan(0)
  expect(approachPush(.5, 6, false)).toBe(0)
  expect(approachPush(.5, 6, true)).toBeGreaterThan(0)
  expect(approachPush(0, 6, true)).toBe(0)
})

it('hands the puck back to the recorded finish continuously, later for a deke', () => {
  for (const deke of [true, false]) {
    expect(approachCarry(1, deke)).toBe(1)
    let prev = 1
    for (let i = 29; i >= 0; i--) {
      const weight = approachCarry(i / 30, deke)
      expect(weight).toBeLessThanOrEqual(prev)
      expect(prev - weight).toBeLessThan(.13)
      prev = weight
    }
    expect(prev).toBe(0)
  }
  expect(approachCarry(.5, true)).toBeGreaterThan(approachCarry(.5, false))
})
