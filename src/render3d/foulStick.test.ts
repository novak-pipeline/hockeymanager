import { describe, expect, it } from 'vitest'
import { FOUL_STICKS, foulPose } from './foulStick'

// (the drawn men are 2.6 to 5.9 ft apart at the fouls of three whole games)
const HIM = [2.6, 3.5, 4.7, 5.9].flatMap((d) => [-0.9, -0.3, 0.3, 0.9].map((a) => ({ x: d * Math.sin(a), z: d * Math.cos(a) })))

describe('a stick foul', () => {
  it('goes where the foul is: the face, the waist, the hands, the skates', () => {
    const at: Record<string, [number, number]> = { 'high-sticking': [4.6, 5.6], hooking: [2.4, 3.4], slashing: [2.2, 3.4], tripping: [0, 0.5] }
    for (const [kind, [low, high]] of Object.entries(at)) for (const him of HIM) {
      const p = foulPose(kind, 0, him)!
      expect(p.w, kind).toBe(1)
      expect(p.blade.lift, kind).toBeGreaterThanOrEqual(low)
      expect(p.blade.lift, kind).toBeLessThanOrEqual(high)
      // the shaft points at him: within a body's width where he stands
      const off = Math.abs(Math.sin(Math.atan2(p.blade.x - p.hand[0]!, p.blade.z - p.hand[2]!) - Math.atan2(him.x - p.hand[0]!, him.z - p.hand[2]!)))
      expect(off * Math.hypot(him.x - p.hand[0]!, him.z - p.hand[2]!), `${kind} ${him.x.toFixed(1)}`).toBeLessThan(1.2)
    }
  })

  it('comes from his hold and goes back to it: on the ice at both ends, no step in between, no faster than a stick is swung', () => {
    for (const [kind, keys] of Object.entries(FOUL_STICKS)) for (const him of HIM) {
      let was = foulPose(kind, keys[0]!.u + 0.001, him)!
      expect(was.w).toBeLessThan(0.01)
      expect(foulPose(kind, keys.at(-1)!.u - 0.001, him)!.w).toBeLessThan(0.01)
      for (let u = keys[0]!.u + 0.011; u < keys.at(-1)!.u; u += 0.01) {
        const p = foulPose(kind, u, him)!
        const ft = Math.hypot(p.blade.x - was.blade.x, p.blade.z - was.blade.z, p.blade.lift - was.blade.lift)
        expect(ft / 0.01, `${kind} ${u.toFixed(2)}`).toBeLessThan(75)
        was = p
      }
    }
  })

  it('is left alone when he is out of reach, and for a foul done with the hands', () => {
    expect(foulPose('hooking', 0, { x: 0, z: 9 })).toBeNull()
    expect(foulPose('holding', 0, { x: 0, z: 3 })).toBeNull()
  })
})
