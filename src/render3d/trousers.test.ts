import { describe, expect, it } from 'vitest'
import { TROUSERS, TROUSER_GLSL, trouserLeg } from './trousers'

describe("an official's trousers", () => {
  it('cover the boot and stay clear of each other', () => {
    // (the top of the boot, measured on the bought skates: x 0.53 to 0.94, z -0.48 to 0.19)
    const [x, z, w, d] = trouserLeg(0.75) as [number, number, number, number]
    expect(x - w).toBeLessThan(0.53); expect(x + w).toBeGreaterThan(0.94)
    expect(z - d).toBeLessThan(-0.44); expect(z + d).toBeGreaterThan(0.19)
    for (let y = 0.6; y < 2.5; y += 0.1) { const leg = trouserLeg(y); expect(leg[0]! - leg[2]!).toBeGreaterThan(0.05) }
  })
  it('narrow from the hip to the ankle without a step where the shorts ended', () => {
    for (let y = 1; y < 2.5; y += 0.05) expect(trouserLeg(y + 0.05)[2]! - trouserLeg(y)[2]!).toBeGreaterThanOrEqual(-1e-9)
    expect(trouserLeg(2.0)[2]! - trouserLeg(1.9)[2]!).toBeLessThan(0.02)
  })
  it('are the same numbers in the shader', () => {
    for (const r of TROUSERS) expect(TROUSER_GLSL).toContain(r[1].toFixed(4))
  })
})
