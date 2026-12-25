import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { BOTTLE, bottleGeometry, FIST, fistFrame, fistOpens, lightBottleGeometry } from './bottle'

describe('the water bottle', () => {
  it('has the size of a quart squeeze bottle, stands on the ground and is light', () => {
    for (const [g, most] of [[bottleGeometry(), 3600], [lightBottleGeometry(), 320]] as const) {
      g.computeBoundingBox()
      const b = g.boundingBox!
      expect(b.min.y).toBeCloseTo(0, 5)
      expect(b.max.y * 12).toBeGreaterThan(10)
      expect(b.max.y * 12).toBeLessThan(11)
      expect((b.max.x - b.min.x) * 12).toBeGreaterThan(2.9)
      expect((b.max.x - b.min.x) * 12).toBeLessThan(3.4)
      expect(g.index!.count / 3).toBeLessThan(most)
    }
  })
  it('faces out all round', () => {
    const g = bottleGeometry(), p = g.getAttribute('position'), n = g.getAttribute('normal')
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.3 && p.getY(i) < 0.6) expect(p.getX(i) * n.getX(i) + p.getZ(i) * n.getZ(i)).toBeGreaterThan(0)
  })
  it('opens the fist round its waist: no finger is left inside it, and nothing beyond the hand moves', () => {
    const F = fistFrame(), at = new Vector3(), out = new Vector3()
    for (let a = 0; a < 6.28; a += 0.3) for (const r of [0.02, 0.06, 0.12, 0.18]) for (const s of [-0.3, -0.15, 0]) {
      at.copy(F.off).addScaledVector(F.p, Math.cos(a) * r).addScaledVector(F.f, Math.sin(a) * r).addScaledVector(F.s, s)
      at.add(fistOpens(at, out, F)).sub(F.off)
      expect(Math.hypot(at.dot(F.p) - FIST.toPalm, at.dot(F.f))).toBeGreaterThan(BOTTLE.waistR - 0.001)
    }
    expect(fistOpens(at.copy(F.off).addScaledVector(F.p, -0.5), out, F).length()).toBe(0)
  })
})
