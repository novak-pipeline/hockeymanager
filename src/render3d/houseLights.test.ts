import * as THREE from 'three'
import { expect, it } from 'vitest'
import { HouseDimmer } from './houseLights'

it('goes dark and comes back to exactly what was built, and leaves a door lit', () => {
  const d = new HouseDimmer(), wall = d.keep(new THREE.MeshLambertMaterial({ color: 0x334455 })), door = d.keep(new THREE.MeshBasicMaterial({ color: 0x334455 }), 0.3), as = wall.color.clone()
  d.set(0)
  expect(wall.color.getHex()).toBe(0)
  expect(door.color.r / as.r).toBeCloseTo(0.3)
  d.set(0.37)
  d.set(1)
  expect(wall.color.equals(as) && door.color.equals(as)).toBe(true)
})
