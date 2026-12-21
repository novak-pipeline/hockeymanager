import { expect, it } from 'vitest'
import { BufferAttribute, Vector3 } from 'three'
import { fitBoot } from './fitBoot'
import type { AthleteTemplate } from './gltfAthlete'

it('keeps the runner grounded, shortens the holder and leaves the shin alone', () => {
  const attr = (a: number[], size = 3) => new BufferAttribute(new Float32Array(a), size)
  const t = {
    position: attr([0, 0, -0.5, 0, 0.2, 0.93, 1, 1, 1]),
    normal: attr([0, 0, 1, 0, 1, 0, 1, 0, 0]),
    skinIndex: attr([1, 1, 2], 1),
    skinWeight: attr([1, 1, 1], 1),
  } as AthleteTemplate
  fitBoot(t, 1, new Vector3(0, 0.76, 0))
  expect(t.position.getY(0)).toBe(0)
  expect(t.position.getY(1)).toBeCloseTo(0.136)
  expect((t.position.getZ(1) - t.position.getZ(0)) * 0.3048).toBeCloseTo(0.296, 3)
  expect(new Vector3().fromBufferAttribute(t.position, 2).toArray()).toEqual([1, 1, 1])
})
