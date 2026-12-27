import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { ARENA_ORIGIN, GLASS_CLIP, arenaToOffice, crowdOf, officeToArena } from './officeWindow'

describe('the window looks onto the arena at true scale', () => {
  it('office metres and arena feet round-trip', () => {
    for (const p of [new THREE.Vector3(0, 1.6, 2.6), new THREE.Vector3(-1.85, 1.62, 2.66), new THREE.Vector3(3, 0, -3)]) {
      const back = arenaToOffice(officeToArena(p))
      expect(back.distanceTo(p)).toBeLessThan(1e-9)
    }
  })

  it('the glass sits behind the end bowl, above the ribbon board, looking down the ice', () => {
    // the glass plane (office z = -3) is arena x = -172 ft; the office floor is 38 ft above the ice
    const glass = officeToArena(new THREE.Vector3(0, 0, -3))
    expect(glass.x).toBeCloseTo(-172, 6)
    expect(glass.y).toBeCloseTo(38, 6)
    // office forward (-z) is down the ice (+x)
    const ahead = officeToArena(new THREE.Vector3(0, 0, -13)).sub(glass)
    expect(ahead.x).toBeGreaterThan(0)
    expect(Math.abs(ahead.z)).toBeLessThan(1e-9)
    // centre ice is about 57 m out from the glass and 11.6 m below the floor
    expect(ARENA_ORIGIN.z).toBeCloseTo(-3 - 172 * 0.3048, 6)
    expect(ARENA_ORIGIN.y).toBeCloseTo(-38 * 0.3048, 6)
  })

  it('everything on the room side of the glass is clipped', () => {
    expect(GLASS_CLIP.distanceToPoint(new THREE.Vector3(-190, 45, 0))).toBeLessThan(0) // the upper bowl over the suite
    expect(GLASS_CLIP.distanceToPoint(new THREE.Vector3(0, 0, 0))).toBeGreaterThan(0) // centre ice
  })

  it('on a day without a game the people go home and the seats stay', () => {
    const geo = new THREE.BoxGeometry(1, 1, 1)
    const seats = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial(), 9000)
    const fans = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial(), 9000)
    const rail = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial(), 40)
    const bowl = new THREE.Group().add(seats, fans, rail)
    expect(crowdOf(bowl, seats)).toEqual([fans])
  })
})
