import * as THREE from 'three'
import { expect, it } from 'vitest'
import { StandLight } from './standLight'

it('goes dark and comes back to exactly what it was, and leaves a door lit', () => {
  const l = new StandLight(), wall = l.surface({ color: 0x808080 }, 'plain'), door = l.lamp(new THREE.MeshBasicMaterial({ color: 0x334455 }), 0.3), sign = l.lamp(new THREE.MeshBasicMaterial({ color: 0x334455 }))
  const sh = { uniforms: {} as Record<string, { value: THREE.Vector3 }>, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader }
  wall.onBeforeCompile(sh as never, null as never)
  expect(sh.fragmentShader).toContain('diffuseColor.rgb *= standLight(vStand);')
  expect(sh.vertexShader).toContain('vStand = ')
  l.set({ key: 0.3, bounce: 0.2, fill: 0.1 })
  const lit = sh.uniforms.uStands!.value.toArray(), as = door.color.clone()
  l.set(undefined, 0)
  expect(sh.uniforms.uStands!.value.length()).toBe(0)
  expect(door.color.r / as.r).toBeCloseTo(0.3)
  expect(sign.color.getHex()).toBe(0)
  l.set(undefined, 0.4)
  l.set(undefined, 1)
  expect(sh.uniforms.uStands!.value.toArray()).toEqual(lit)
  expect(door.color.equals(as)).toBe(true)
})
