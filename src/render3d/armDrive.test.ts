import { describe, expect, it } from 'vitest'
import { armDrive, loosely, PUMP, pump } from './armDrive'

const man = { drive: 0.6, speedFt: 22, involved: false, backward: 0, dead: false }
/** Where a turn about him (+ = to his left) takes a point of his own frame: x to his left, z ahead. */
const turned = (x: number, z: number, a: number) => ({ x: x * Math.cos(a) + z * Math.sin(a), z: z * Math.cos(a) - x * Math.sin(a) })

describe('the arms go with the push', () => {
  it('more the harder he works and the faster he goes', () => {
    expect(armDrive(0.5, { ...man, drive: 1 })).toBeGreaterThan(armDrive(0.5, { ...man, drive: 0.2 }) * 1.1)
    expect(armDrive(0.5, man)).toBeGreaterThan(armDrive(0.5, { ...man, speedFt: 9 }) * 1.3)
    expect(armDrive(0.5, { ...man, speedFt: 3 })).toBe(0)
  })
  it('not with the puck or as one comes to him, hardly going backward, and not the same from man to man', () => {
    expect(armDrive(0.5, { ...man, involved: true })).toBe(0)
    expect(armDrive(0.5, { ...man, backward: 1 })).toBeLessThan(0.25 * armDrive(0.5, man))
    expect(armDrive(1, man)).toBeGreaterThan(armDrive(0, man) * 1.4)
  })
  it('is still when he does not push', () => {
    const p = pump(1, 0)
    expect(Math.abs(p.turn) + Math.abs(p.back) + Math.abs(p.shaft)).toBe(0)
  })
  // (a left shot without the puck: the top hand by his right hip, the shaft lying 45 degrees out to his left as he carries it, the low hand on it)
  const REST = 0.79
  const hands = (beat: number) => {
    const p = pump(1, beat), t = turned(-1.1, 0.6, p.turn), a = REST + p.shaft
    return { top: t.z - p.back, low: t.z - p.back + 1.3 * Math.cos(a), shaft: a }
  }
  it('the hand on the pushing side goes forward, the other one back, half a foot and more between them', () => {
    const still = hands(0), blade = hands(1), other = hands(-1)
    expect(blade.top).toBeLessThan(still.top - 0.3)
    expect(other.top).toBeGreaterThan(still.top + 0.3)
    // (what the low hand gains on the top one: it is on the same stick)
    expect(blade.low - blade.top).toBeGreaterThan(still.low - still.top + 0.25)
    expect(other.low - other.top).toBeLessThan(still.low - still.top - 0.25)
  })
  it('the stick comes in front of him but never points straight ahead, a lance, and two pushes at once have no more than one', () => {
    expect(hands(1).shaft).toBeGreaterThan(0.05)
    expect(hands(-1).shaft).toBeLessThan(1.4)
    expect(Math.abs(pump(1, 3).turn)).toBeLessThanOrEqual(PUMP.hold)
    expect(Math.abs(pump(1, 0.5).turn)).toBeGreaterThan(0.6 * PUMP.hold)
  })
})

describe('loose arms', () => {
  it('swing on when he stops pushing and are still again within a second and a half, whatever the pace of the pictures', () => {
    for (const dt of [1 / 60, 1 / 24]) {
      const s: [number, number] = [0, 0], out: number[] = []
      for (let t = 0; t < 2.6; t += dt) out.push(loosely(s, t < 0.6 ? 1 : 0, dt))
      const after = out.slice(Math.round(0.6 / dt))
      expect(Math.max(...out), `${dt}`).toBeLessThan(1.4)
      expect(Math.min(...after), `${dt}`).toBeLessThan(-0.1)
      expect(Math.max(...after.slice(Math.round(1.5 / dt)).map(Math.abs)), `${dt}`).toBeLessThan(0.02)
    }
  })
})
