import { describe, expect, it } from 'vitest'
import { BONE_NAMES } from './athlete'
import { LEG_FRAG, LEG_SHADE, legVert, limbShade } from './legs'

/** 61 bones, as he has. */
const NAMES = Array.from({ length: 61 }, (_, i) => ['LeftUpperArm', 'LeftLowerArm', 'RightUpperArm', 'RightLowerArm'][i] ?? `b${i}`)

describe('the shade between his legs', () => {
  const hip = [-0.4, 3, 0], knee = [-0.5, 1.7, 0], r = LEG_SHADE.thigh
  it('is dark where a thigh faces the other one, and open on its far side', () => {
    const inside = limbShade([0.1, 2.3, 0], [-1, 0, 0], hip, knee, r), outside = limbShade([0.9, 2.3, 0], [1, 0, 0], hip, knee, r)
    expect(inside).toBeGreaterThan(0.6)
    expect(outside).toBe(0)
  })
  it('goes as his legs part', () => {
    const at = (x: number): number => limbShade([x, 2.3, 0], [-1, 0, 0], hip, knee, r)
    expect(at(0.1)).toBeGreaterThan(at(0.6))
    expect(at(0.6)).toBeGreaterThan(at(1.5))
  })
  it('never takes more light than there is, on the limb itself either', () => {
    for (const x of [-0.45, -0.2, 0, 0.5]) { const s = limbShade([x, 2.3, 0.01], [-1, 0, 0], hip, knee, r); expect(s).toBeGreaterThanOrEqual(0); expect(s).toBeLessThanOrEqual(1) }
  })
  it('reads the thighs where press.ts keeps them, after his bones', () => {
    expect(legVert(NAMES).main).toContain(`legA = getBoneMatrix(${(BONE_NAMES.length + 61).toFixed(4)})`)
    expect(LEG_FRAG.relief).toContain('legCloth(vRest, vLeg.y, vLeg.z > 1.2, seam_)')
  })
})

describe('at low quality', () => {
  it('works out none of the shade: every part of it hangs on the one switch', () => {
    expect(legVert(NAMES).main.replace(/\s+/g, ' ')).toContain('if (uShade < 0.5) { } else if (uv2.x >= 0.6665) {')
    for (const part of [LEG_FRAG.colour, LEG_FRAG.relief, LEG_FRAG.light]) expect(part).toContain('if (uShade > 0.5')
  })
})
