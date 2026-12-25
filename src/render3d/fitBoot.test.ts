import { expect, it } from 'vitest'
import { BufferAttribute, Vector3 } from 'three'
import { fitBoot, levelBoot } from './fitBoot'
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

it('levels a runner bound with its toe up, whatever gaps its holder has, and leaves the shin alone', () => {
  const at: number[] = [], w: number[] = [], bone: number[] = []
  const put = (x: number, y: number, z: number, b = 1): void => { at.push(x, y, z); w.push(1); bone.push(b) }
  // (a runner 1.2 ft long that climbs 0.3 ft a foot, a gap in the middle where only the holder is, and a shin)
  for (let z = -0.2; z <= 1; z += 0.02) put(0, (z > 0.35 && z < 0.5 ? -0.3 : -0.7) + 0.3 * z + 0.76, z)
  put(0, 1.5, 0.1, 2)
  const t = { position: new BufferAttribute(new Float32Array(at), 3), normal: new BufferAttribute(new Float32Array(at.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3), skinIndex: new BufferAttribute(new Float32Array(bone), 1), skinWeight: new BufferAttribute(new Float32Array(w), 1) } as AthleteTemplate
  expect(levelBoot(t, 1, new Vector3(0, 0.76, 0))).toBeCloseTo(Math.atan(0.3), 3)
  const n = t.position.count - 1
  for (const i of [0, 10, 40, n - 1]) expect(t.position.getY(i)).toBeCloseTo(0, 2)
  expect(new Vector3().fromBufferAttribute(t.position, n).y).toBeCloseTo(1.5)
})
