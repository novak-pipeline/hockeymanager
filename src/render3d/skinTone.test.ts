import { expect, it } from 'vitest'
import { MeshStandardMaterial, Texture } from 'three'
import { SKIN_TONES } from '../domain/skinTone'
import { AthleteRig } from './athlete'
import { garmentAt, gearMaterial, mendBack, mendNormals } from './ownerKit'
import { gearAccent, helmetFor, kitFor, maskColours } from './palette'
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

it('takes the embossed number out of the back and keeps the cloth round it', () => {
  const S = 1024
  const n = new Uint8ClampedArray(S * S * 4)
  for (let i = 0; i < S * S; i++) n.set([128, 128, 255, 255], i * 4)
  n[(700 * S + 300) * 4] = 40 // a fold elsewhere on the sweater
  for (let y = 290; y < 363; y++) for (let x = 463; x < 562; x++) n[(y * S + x) * 4] = 230
  mendNormals(n, S)
  let worst = 0
  for (let y = 285; y < 400; y++) for (let x = 458; x < 568; x++) worst = Math.max(worst, Math.abs(n[(y * S + x) * 4]! - 128))
  expect(worst).toBeLessThanOrEqual(1)
  expect(n[(700 * S + 300) * 4]).toBe(40)
})

it('knows sock, breezers and sweater by place', () => {
  expect(garmentAt(0.15, 0.2)).toBe(5)
  expect(garmentAt(0.88, 0.92)).toBe(4)
  for (const [u, v] of [[0.5, 0.2], [0.5, 0.32], [0.2, 0.5], [0.8, 0.5], [0.5, 0.82]] as const) expect(garmentAt(u, v)).toBe(1)
})

it('dresses gloves, pads and mask in the club colour on the road too', () => {
  const road = kitFor(0x0a3a8c, 'away')
  expect(gearAccent(road, false)).toBe(road.gloves)
  expect(gearAccent(road, true)).toBe(0x0a3a8c)
  const black = maskColours({ ...kitFor(0x101010, 'home'), helmet: 0x101010, trim: 0xffb81c })
  expect(black).toEqual({ base: 0x101010, line: 0xffb81c })
  const yellow = maskColours({ ...kitFor(0xffb81c, 'home'), helmet: 0xffb81c, trim: 0xffb81c, trim2: 0x041e42 })
  expect(yellow.line).toBe(0x041e42)
})
