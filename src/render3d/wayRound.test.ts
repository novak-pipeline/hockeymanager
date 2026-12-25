import { describe, expect, it } from 'vitest'
import { newWalk, walkTo } from './officials'
import { lookAhead } from './crewWay'
import { doorSpot, wayRound, type OnIce as Mover } from './wayRound'

const DT = 1 / 60
/** He skates for a spot at 25 ft/s, pushing no harder than 48 ft/s2, among men who go on as they go: the nearest he comes, and the hardest he is thrown. */
function off(me: Mover, tx: number, tz: number, others: Mover[], look: boolean): { near: number; hard: number; there: boolean } {
  let near = 99, hard = 0, there = false
  for (let i = 0; i < 4 / DT && !there; i++) {
    const dx = tx - me.x, dz = tz - me.z, d = Math.hypot(dx, dz), by = look ? wayRound({ ...me, vx: (dx / d) * 25, vz: (dz / d) * 25 }, others) : { x: 0, z: 0 }
    const ax = (dx / d) * 25 + by.x - me.vx, az = (dz / d) * 25 + by.z - me.vz, k = Math.min(1, (48 * DT) / Math.max(1e-6, Math.hypot(ax, az)))
    hard = Math.max(hard, (Math.hypot(ax, az) * k) / DT)
    me.vx += ax * k; me.vz += az * k; me.x += me.vx * DT; me.z += me.vz * DT
    for (const o of others) { o.x += o.vx * DT; o.z += o.vz * DT; near = Math.min(near, Math.hypot(me.x - o.x, me.z - o.z)) }
    there = d < 1.5
  }
  return { near, hard, there }
}

describe('the way round other people', () => {
  const cases: Array<[string, Mover[]]> = [
    ['a mate who stands in the way', [{ x: 0, z: 15, vx: 0, vz: 0 }]],
    ['a mate who comes the other way', [{ x: 0, z: 36, vx: 0, vz: -20 }]],
    ['a mate who crosses', [{ x: -16, z: 18, vx: 20, vz: 0 }]],
    ['two men side by side', [{ x: -1.6, z: 18, vx: 0, vz: 0 }, { x: 1.6, z: 18, vx: 0, vz: 0 }]],
  ]
  it.each(cases)('%s: he passes clear of him, gets there, and is not thrown', (_n, others) => {
    const start = (): Mover => ({ x: 0, z: 0, vx: 0, vz: 25 }), copy = (): Mover[] => others.map((o) => ({ ...o }))
    const was = off(start(), 0, 41, copy(), false), now = off(start(), 0, 41, copy(), true)
    expect(was.near).toBeLessThan(2)
    expect(now.near).toBeGreaterThan(1.9)
    expect(now.there).toBe(true)
    expect(now.hard).toBeLessThanOrEqual(48.1)
  })
  it('nobody near his path: he does not swerve', () => {
    expect(wayRound({ x: 0, z: 0, vx: 0, vz: 25 }, [{ x: 8, z: 10, vx: 0, vz: 0 }, { x: 0, z: -4, vx: 0, vz: 0 }])).toEqual({ x: 0, z: 0 })
  })
  it('one who asks for more room gets it as he is passed, and is not pushed off where both stand', () => {
    const at = { x: 0.5, z: 12, vx: 0, vz: 0 }, me = { x: 0, z: 0, vx: 0, vz: 12 }
    const near = wayRound(me, [at]), wide = wayRound(me, [{ ...at, room: 4.5 }])
    expect(Math.abs(wide.x)).toBeGreaterThan(Math.abs(near.x) + 1)
    expect(wayRound({ x: 0, z: 0, vx: 0, vz: 0 }, [{ x: 2, z: 0, vx: 0, vz: 0, room: 4.5 }])).toEqual({ x: 0, z: 0 })
  })
  it('an official who stands still gets out of the way of a man coming at him', () => {
    for (const vx of [18, 25, 30]) {
      const w = newWalk(0, 39, 0), man = { x: -40, z: 39.5, vx, vz: 0 }
      let near = 99
      for (let i = 0; i < 180; i++) {
        man.x += man.vx * DT
        walkTo(w, 0, 39, 8, false, 2.5, DT, [], [lookAhead(man)])
        near = Math.min(near, Math.hypot(w.x - man.x, w.z - man.z))
      }
      expect(near, `at ${vx} ft/s`).toBeGreaterThan(1.9)
    }
  })
  it('a player who curls into an official: he goes by the way the player really goes, not straight on', () => {
    const at = (t: number): { x: number; z: number } => ({ x: 14 * Math.sin(1.2 * t), z: 30 + 14 * (Math.cos(1.2 * t) - 1) })
    const run = (known: boolean): number => {
      const w = newWalk(at(1.2).x, at(1.2).z, 0)
      let near = 99
      for (let t = 0; t < 2.4; t += DT) {
        const a = at(t), b = at(t + DT), man = { ...a, vx: (b.x - a.x) / DT, vz: (b.z - a.z) / DT, ...(known ? { path: [0.2, 0.4, 0.6, 0.8, 1, 1.2].map((s) => ({ t: s, ...at(t + s) })) } : {}) }
        walkTo(w, at(1.2).x, at(1.2).z, 8, false, 2.5, DT, [], [lookAhead(man)])
        near = Math.min(near, Math.hypot(w.x - b.x, w.z - b.z))
      }
      return near
    }
    expect(run(true)).toBeGreaterThan(1.9)
    expect(run(true)).toBeGreaterThanOrEqual(run(false) - 0.05)
  })
  it('two men coming on together climb over side by side', () => {
    expect(doorSpot(20, [], 2.8)).toBe(20)
    expect(doorSpot(20, [20], 2.8)).toBeCloseTo(17.2)
    const all: number[] = []
    for (const x of [20, 20, 20.5, 19]) all.push(doorSpot(x, all, 2.8))
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) expect(Math.abs(all[i]! - all[j]!)).toBeGreaterThanOrEqual(2.8 - 1e-6)
  })
})
