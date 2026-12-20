/**
 * The arena art path (npm run build:arena): no art → the procedural arena; with the art, the
 * impostor crowd dresses its fans from the two clubs and keeps neutrals out of sweaters.
 */
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { loadArenaArt, type ArenaArt } from './arenaArt'
import { ImpostorCrowd, type FanSeat } from './crowdImpostor'
import { kitFor } from './palette'

const VARIANTS: ArenaArt['manifest']['crowd']['variants'] = [
  { sex: 'm', top: 'jersey', hair: 'cap', jersey: true, headwear: true, bald: false },
  { sex: 'f', top: 'tee', hair: 'long', jersey: false, headwear: false, bald: false },
  { sex: 'm', top: 'coat', hair: 'short', jersey: false, headwear: false, bald: false },
  { sex: 'f', top: 'jersey', hair: 'pony', jersey: true, headwear: false, bald: false },
]

function fakeArt(): ArenaArt {
  return {
    manifest: {
      version: 1,
      crowd: { cellW: 3.4, cellH: 8, anchorV: 0.8, elevDeg: 20, cols: 18, rows: VARIANTS.length, poses: ['sit', 'clap', 'cheer', 'fist', 'dismay', 'lean'], views: ['front', 'side', 'back'], variants: VARIANTS, mask: 'crowd_mask.png', shade: 'crowd_shade.png' },
      textures: {},
    },
    crowdMask: new THREE.Texture(),
    crowdShade: new THREE.Texture(),
    concrete: null,
    metal: null,
  }
}

const seats = (n: number): FanSeat[] => Array.from({ length: n }, (_, i) => ({ x: i * 2.15, y: 10, z: 60, ry: Math.PI, light: 0.5 }))

describe('arena art', () => {
  it('is absent without the preload bridge (plain browser, tests): the procedural arena stays', async () => {
    expect(await loadArenaArt()).toBeNull()
  })

  it('draws the whole crowd as one instanced quad draw', () => {
    const crowd = new ImpostorCrowd(seats(500), fakeArt(), { home: 0x1f4fbf, away: 0xc8102e })
    const geo = crowd.mesh.geometry as THREE.InstancedBufferGeometry
    expect(geo.instanceCount).toBe(500)
    expect(geo.getAttribute('position').count).toBe(4)
    expect(crowd.mesh.frustumCulled).toBe(false)
  })

  it('puts sweaters only on fans with a side, and mostly the home side', () => {
    const crowd = new ImpostorCrowd(seats(2000), fakeArt(), { home: 0x1f4fbf, away: 0xc8102e })
    const geo = crowd.mesh.geometry as THREE.InstancedBufferGeometry
    const info = geo.getAttribute('aInfo') as THREE.InstancedBufferAttribute
    let home = 0
    let away = 0
    for (let i = 0; i < info.count; i++) {
      const team = info.getY(i)
      const variant = VARIANTS[info.getZ(i)]!
      if (team === 0) expect(variant.jersey).toBe(false)
      if (team > 0) home++
      if (team < 0) away++
    }
    expect(home).toBeGreaterThan(away * 4)
    expect(away).toBeGreaterThan(0)
  })

  it('re-dresses the home fans in the new club colour on setColors', () => {
    const crowd = new ImpostorCrowd(seats(800), fakeArt(), { home: 0x1f4fbf, away: 0xc8102e })
    const geo = crowd.mesh.geometry as THREE.InstancedBufferGeometry
    const info = geo.getAttribute('aInfo') as THREE.InstancedBufferAttribute
    const shirt = geo.getAttribute('aShirt') as THREE.InstancedBufferAttribute
    const greenish = (): number => {
      let n = 0
      for (let i = 0; i < shirt.count; i++) if (info.getY(i) > 0 && shirt.getY(i) > shirt.getX(i) * 1.5 && shirt.getY(i) > shirt.getZ(i) * 1.5) n++
      return n
    }
    const before = greenish()
    crowd.setColors({ home: kitFor(0x0b8a3a, 'home').jersey, away: 0xc8102e })
    expect(greenish()).toBeGreaterThan(before + 50)
  })
})
