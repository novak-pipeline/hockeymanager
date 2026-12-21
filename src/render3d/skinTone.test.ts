import { expect, it } from 'vitest'
import { MeshStandardMaterial, Texture } from 'three'
import { SKIN_TONES } from '../domain/skinTone'
import { AthleteRig } from './athlete'
import { gearMaterial, mendBack } from './ownerKit'
import { helmetFor, kitFor } from './palette'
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

it('paints the helmet in the club colour with a dark sweater and white with a white one', () => {
  const home = kitFor(0x0a3a8c, 'home')
  expect(helmetFor(home)).toBe(home.helmet)
  expect(helmetFor(kitFor(0x0a3a8c, 'away'))).toBe(0xf4f4f2)
  const gear = gearMaterial(new Texture(), new Texture(), 0xffffff, false, helmetFor(home))
  expect(gear.userData.uHelmet.value.getHex()).toBe(home.helmet)
})

it('lays the weave over the old number on the back, and leaves everything else alone', () => {
  const S = 1024
  const k = new Uint8ClampedArray(S * S * 4)
  for (let i = 0; i < S * S; i++) { k[i * 4] = 40; k[i * 4 + 1] = 180 + (Math.floor(i / S) % 16) }
  const clean = k.slice()
  for (let y = 290; y < 363; y++) for (let x = 463; x < 562; x++) k[(y * S + x) * 4 + 1] = 90
  mendBack(k, S)
  expect(k.findIndex((v, i) => v !== clean[i])).toBe(-1)
})
