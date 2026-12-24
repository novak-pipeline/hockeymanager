import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { SOFT_SHADOW, SOFT_SHADOW_PARS, softShadowParams } from './softShadow'

describe('soft shadows on the ice', () => {
  it('gives its numbers in the light camera: a lift of so many feet is that much of its depth', () => {
    const cam = new THREE.PerspectiveCamera(64, 1, 110, 490)
    const dist = 300
    const depth = (d: number): number => (new THREE.Vector3(0, 0, -d).applyMatrix4(cam.projectionMatrix).z + 1) / 2
    const [wide, tight, lift, dark] = softShadowParams(380, 110, 490, dist)
    expect(lift).toBeCloseTo(depth(dist) - depth(dist - SOFT_SHADOW.liftFt), 4)
    expect(wide * 380).toBeCloseTo(SOFT_SHADOW.wideFt)
    expect(tight).toBeLessThan(wide / 2)
    expect(dark).toBeLessThan(1)
  })
  it("hooks three's own shadow call, and hands it back when off", () => {
    expect(THREE.ShaderChunk.shadowmap_pars_fragment).toContain('getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord )')
    expect(THREE.ShaderChunk.shadowmap_pars_fragment).toContain('vogelDiskSample')
    expect(SOFT_SHADOW_PARS).toContain('#define getShadow iceShadow')
  })
})
