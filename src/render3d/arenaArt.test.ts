/**
 * The arena art path: no art → the procedural arena; with the art, the
 * impostor crowd dresses its fans from the two clubs and keeps neutrals out of sweaters.
 */
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { loadArenaArt } from './arenaArt'
import { ImpostorCrowd, type CrowdCards, type CrowdVariant, type FanSeat } from './crowdImpostor'
import { kitFor } from './palette'

const VARIANTS: CrowdVariant[] = [
  { jersey: true, headwear: true, bald: false },
  { jersey: false, headwear: false, bald: false },
  { jersey: false, headwear: false, bald: false },
  { jersey: true, headwear: false, bald: false },
]

const fakeArt = (): CrowdCards => ({ variants: VARIANTS, mask: new THREE.Texture(), form: new THREE.Texture(), rows: 8 })

const seats = (n: number): FanSeat[] => Array.from({ length: n }, (_, i) => ({ x: i * 2.15, y: 10, z: 60, ry: Math.PI, light: 0.5 }))

describe('arena art', () => {
  it('is absent without a browser (tests): the procedural arena stays', async () => {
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
