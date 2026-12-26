import { describe, expect, it } from 'vitest'
import { BACKHAND_FROM, PASS_MOVES, PASS_SPOT, PASS_FACE, passFacing, passMoveFor, passPose, passSpan, TAKE, takeGo, takeHands, takePose, type PassMove, type PassPose, type PlannedPass } from './passMoves'

const ALL = Object.keys(PASS_MOVES) as PassMove[]
const AIMS = Array.from({ length: 25 }, (_, i) => -3 + i * 0.25)
const run = (k: PassMove, aim: number): { u: number; p: PassPose }[] => { const [a, b] = passSpan(k); return Array.from({ length: Math.round((b - a) * 240) - 1 }, (_, i) => a + (i + 1) / 240).map((u) => ({ u, p: passPose(k, u, aim, PASS_SPOT)! })) }

describe('the passes', () => {
  it('has the blade on the puck and all of his arms at the release, whichever way it goes, and nothing at the ends', () => {
    for (const k of ALL) for (const aim of AIMS) {
      const r = run(k, aim), p = passPose(k, 0, aim, PASS_SPOT)!
      expect(r[0]!.p.w, k).toBeLessThan(0.03)
      expect(r.at(-1)!.p.w, k).toBeLessThan(0.03)
      expect(p.w, k).toBeGreaterThan(0.99)
      expect(Math.hypot(p.blade.x - PASS_SPOT.x, p.blade.z - PASS_SPOT.z), `${k} ${aim}`).toBeLessThan(0.01)
      expect(p.blade.lift, k).toBe(0)
    }
  })
  it('keeps the blade down on the puck until it is gone, and only a saucer lifts it high after', () => {
    for (const k of ALL) for (const { u, p } of run(k, -0.8)) {
      if (u < 0) expect(p.blade.lift, `${k} ${u}`).toBe(0)
      expect(p.blade.lift, `${k} ${u}`).toBeLessThan(k === 'saucer' ? 1.9 : 1)
    }
  })
  it('draws the puck back from the man he passes to and follows it at him', () => {
    for (const k of ['sweep', 'snap', 'saucer'] as const) for (const aim of [-1.2, -0.8, -0.4]) {
      const along = (p: PassPose): number => (p.blade.x - PASS_SPOT.x) * Math.sin(aim) + (p.blade.z - PASS_SPOT.z) * Math.cos(aim)
      const r = run(k, aim)
      expect(Math.min(...r.filter((x) => x.u < 0).map((x) => along(x.p))), `${k} ${aim}`).toBeLessThan(-0.5)
      expect(Math.max(...r.filter((x) => x.u > 0).map((x) => along(x.p))), `${k} ${aim}`).toBeGreaterThan(0.6)
    }
  })
  it('moves without a jump', () => {
    for (const k of ALL) for (const aim of AIMS) {
      const r = run(k, aim)
      for (let i = 1; i < r.length; i++) for (const c of ['trunk', 'look', 'hand'] as const) r[i]!.p[c].forEach((v, j) => expect(Math.abs(v - r[i - 1]!.p[c][j]!), `${k} ${aim} ${c} ${r[i]!.u}`).toBeLessThan(0.16))
    }
  })
  it('plays it forehand ahead and across, backhand out to the stick side, and first time when it has only just come', () => {
    const p = { t: 10, kind: 'tape', releaseS: 0.2, dist: 35, first: false }
    for (let i = 0; i < 40; i++) {
      expect(['sweep', 'snap']).toContain(passMoveFor(p, 'p' + i, BACKHAND_FROM - 0.1))
      expect(['backhand', 'flick']).toContain(passMoveFor(p, 'p' + i, BACKHAND_FROM + 0.1))
      expect(passMoveFor({ ...p, first: true }, 'p' + i, -1)).toBe('touch')
      expect(passMoveFor({ ...p, kind: 'saucer' }, 'p' + i, -1)).toBe('saucer')
      expect(passMoveFor({ ...p, kind: 'drop', dist: 7 }, 'p' + i, 3)).toBe('drop')
    }
  })
  it('makes some men sweepers and some snappers, and none of them always the same', () => {
    const n = Array.from({ length: 40 }, (_, i) => Array.from({ length: 50 }, (_, t) => passMoveFor({ t: t * 9.3, kind: 'tape', releaseS: 0.15 + (t % 3) * 0.05, dist: 14 + (t % 7) * 7, first: false }, 'p' + i, -0.5)).filter((m) => m === 'sweep').length / 50)
    expect(Math.min(...n)).toBeLessThan(0.45)
    expect(Math.max(...n)).toBeGreaterThan(0.6)
    expect(n.filter((x) => x > 0.05 && x < 0.95).length).toBeGreaterThan(30)
  })
})

describe('taking a pass', () => {
  it('goes out to meet the puck, gives as it comes and is back where it was', () => {
    for (let i = 0; i < 20; i++) {
      const h = takeHands('p' + i)
      expect(takeGo(0.5, null, h)).toBe(0)
      expect(takeGo(0, null, h)).toBeCloseTo(TAKE.out)
      expect(takeGo(0, 0, h)).toBeCloseTo(TAKE.out)
      expect(takeGo(0, h.soft, h)).toBeCloseTo(-h.give)
      expect(takeGo(0, TAKE.holdS, h)).toBeCloseTo(0)
      // (inside the foot the drawn puck may be off the sim's)
      expect(h.give).toBeLessThan(1)
    }
  })
  it('reaches for one ahead or beside him, never back through his legs', () => {
    const h = takeHands('p1'), own = { x: 2.2, z: 2.9 }
    for (let aim = -3; aim <= 3; aim += 0.1) for (const go of [0.9, 0, -0.7]) {
      const p = takePose(aim, own, go, 1, h)
      expect(Math.hypot(p.blade.x, p.blade.z), `${aim} ${go}`).toBeGreaterThan(1.5)
      expect(p.blade.lift).toBe(0)
    }
  })
  it('gives some men softer hands than others', () => {
    const g = Array.from({ length: 40 }, (_, i) => takeHands('p' + i).give)
    expect(Math.max(...g) - Math.min(...g)).toBeGreaterThan(0.35)
  })
})

describe('a man comes round to his pass', () => {
  const off = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
  const pass = (line: number, dist: number, more: Partial<PlannedPass> = {}): PlannedPass => ({ t: 10, x: 0, z: 0, tx: Math.sin(line) * dist, tz: Math.cos(line) * dist, dist, kind: 'tape', releaseS: 0.2, first: false, ...more }) as PlannedPass
  // turning as fast as he may for a shot or a pass (150 deg/s), while the sim would keep him as he stands
  const at = (is: number, q: PlannedPass): { left: number; went: number } => {
    let a = is, went = 0
    for (let now = 8.5; now < 10; now += 1 / 60) {
      const to = passFacing([q], now, a, is)
      if (to === null) continue
      const d = Math.atan2(Math.sin(to - a), Math.cos(to - a)), step = Math.sign(d) * Math.min(Math.abs(d), (150 * Math.PI) / 180 / 60)
      a += step; went += Math.abs(step)
    }
    return { left: off(a, Math.atan2(q.tx, q.tz)), went }
  }
  it('stands no further off its line than its length allows, from any way he stood, and turns the short way', () => {
    for (let line = -3; line <= 3; line += 0.5) for (let is = -3; is <= 3; is += 0.25) for (const [dist, most] of [[14, 85], [20, 76], [28, 62], [60, 62]] as const) {
      const r = at(is, pass(line, dist)), n = `${line} ${is} ${dist}`
      expect(r.left * 57.3, n).toBeLessThan(most + 1)
      expect(r.went * 57.3, n).toBeLessThan(181 - Math.min(most, 62))
    }
  })
  it('leaves the short ones, the drops and everything not due yet alone', () => {
    expect(passFacing([pass(0, PASS_FACE.ft[0] - 1)], 9.9, 3, 3)).toBeNull()
    expect(passFacing([pass(0, 40, { kind: 'drop' })], 9.9, 3, 3)).toBeNull()
    expect(passFacing([pass(0, 40)], 8.9, 3, 3)).toBeNull()
    expect(passFacing([pass(0, 40, { first: true })], 9.3, 3, 3)).toBeNull()
  })
})
