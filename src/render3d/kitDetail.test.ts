import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { applyKitDetail, detailTexels, KIT_LAYERS } from './kitDetail'

describe('kit detail', () => {
  const S = 16
  const h = new Uint8Array(S * S).map((_, i) => 90 + ((i * 37) % 71))
  it('never shifts a colour: the multiplier averages to one', () => {
    const t = detailTexels(h, S)
    let sum = 0
    for (let i = 2; i < t.length; i += 4) sum += t[i]! / 127.5
    expect(sum / (S * S)).toBeCloseTo(1, 2)
  })
  it('bumps point down the slope and wrap round the tile', () => {
    const ramp = new Uint8Array(S * S).map((_, i) => ((i % S) < S / 2 ? 100 : 160))
    const t = detailTexels(ramp, S)
    const nx = (x: number) => t[x * 4]! - 127.5
    expect(nx(S / 2)).toBeLessThan(-10) // climbing with +x: the normal leans back
    expect(nx(0)).toBeGreaterThan(10) // the tile's own edge falls
    expect(Math.abs(nx(3))).toBeLessThan(1)
  })
  it('patches every part of the standard shader it relies on', () => {
    for (const part of ['clothes', 'gear', 'goalieGear', 'body', 'tape'] as const) {
      const m = applyKitDetail(new THREE.MeshStandardMaterial(), part)
      const sh = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
      m.onBeforeCompile(sh as never, null as never)
      for (const s of ['kitPart(', 'roughnessFactor = clamp(kitRough', 'tbn * vec3((kitTex.rg']) expect(sh.fragmentShader).toContain(s)
      expect(sh.uniforms).toHaveProperty('tKitDetail')
      expect(m.customProgramCacheKey()).toContain(part === 'goalieGear' ? 'kit-gear' : `kit-${part}`)
    }
    expect(KIT_LAYERS).toHaveLength(8)
  })
  it('hangs only the sweaters in folds, and not until a look asks', () => {
    for (const part of ['clothes', 'gear', 'tape'] as const) {
      const m = applyKitDetail(new THREE.MeshStandardMaterial(), part)
      const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }
      m.onBeforeCompile(sh as never, null as never)
      expect(sh.fragmentShader).not.toContain('KIT_SLOPE')
      expect(sh.fragmentShader.includes('kitFolds(')).toBe(part === 'clothes')
      expect(sh.uniforms.uKitFolds!.value).toBe(0)
      if (part !== 'clothes') continue
      ;(m.userData.uKitFolds as { value: number }).value = 2
      expect(sh.uniforms.uKitFolds!.value).toBe(2)
    }
  })
})
