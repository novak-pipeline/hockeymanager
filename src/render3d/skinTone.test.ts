import { expect, it } from 'vitest'
import { MeshStandardMaterial, Texture } from 'three'
import { SKIN_TONES } from '../domain/skinTone'
import { AthleteRig } from './athlete'
import { gearMaterial } from './ownerKit'
import { renderFromHelmet } from './rigSections'
import { bareHands } from './officialHands'

it('shares the program, isolates wearers and keeps the live uniform in a sleeve clone', () => {
  const map = new Texture(), normal = new Texture()
  const gear = gearMaterial(map, normal, 0xffffff)
  const other = gearMaterial(map, normal, 0xffffff, true)
  const rig = new AthleteRig(false, 1, [new MeshStandardMaterial(), gear])
  rig.setSkinTone(0)
  expect(gear.customProgramCacheKey()).toBe(other.customProgramCacheKey())
  expect(gear.normalMap).toBe(other.normalMap)
  renderFromHelmet(rig, () => {
    const clone = Array.isArray(rig.mesh.material) && rig.mesh.material[1]
    if (!clone) throw Error('missing sleeve')
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' } as unknown as Parameters<typeof clone.onBeforeCompile>[0]
    clone.onBeforeCompile(shader, {} as Parameters<typeof clone.onBeforeCompile>[1])
    expect(shader.uniforms.uSkin).toBe(gear.userData.uSkin)
    rig.setSkinTone(7)
    expect(shader.uniforms.uSkin!.value.getHex()).toBe(SKIN_TONES[7])
    expect(other.userData.uSkin.value.getHex()).toBe(SKIN_TONES[2])
  })
  bareHands(rig)
  for (const side of ['L', 'R']) {
    const hand = rig.mesh.getObjectByName('official-hand-' + side)
    expect(hand).toMatchObject({ material: { color: gear.userData.uSkin.value } })
  }
})
