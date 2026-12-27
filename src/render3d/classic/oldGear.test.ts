import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { AthleteTemplate, OwnerAssets } from '../gltfAthlete'
import type { Kit } from '../palette'
import { bareHeaded, bareSkull, oldKit, oldMen } from './oldGear'

/** A stand-in for the bought man: a head of triangles, a helmet over it and a visor, on the gear sheet's own corners. */
function standIn(): AthleteTemplate {
  const at: number[] = [], n: number[] = [], uv: number[] = [], put = (r: number, u: number, v: number): void => {
    for (let a = 0; a < 24; a++) for (const y of [-0.3, 0.1, 0.4]) {
      const h = Math.sqrt(Math.max(0.01, 0.2 - y * y)), d = new THREE.Vector3(Math.cos(a) * h, y, Math.sin(a) * h).normalize()
      at.push(d.x * r, 5.8 + d.y * r, d.z * r); n.push(d.x, d.y, d.z); uv.push(u, v)
    }
  }
  put(0.45, 0.2, 0.8); put(0.6, 0.8, 0.8); put(0.65, 0.8, 0.8)
  return {
    position: new THREE.Float32BufferAttribute(at, 3), normal: new THREE.Float32BufferAttribute(n, 3), uvOwn: new THREE.Float32BufferAttribute(uv, 2),
    groups: [{ group: 'gear', start: 0, count: 144 }, { group: 'visor', start: 144, count: 72 }], joints: { head: new THREE.Vector3(0, 5.6, 0) },
  } as unknown as AthleteTemplate
}
const kit = { gloves: 1, helmet: 2 } as unknown as Kit

describe('old equipment', () => {
  it('takes the helmet and the visor off a copy and leaves the loaded man as he was', () => {
    const man = standIn(), before = Array.from(man.position.array), bare = bareHeaded(man)
    expect(Array.from(man.position.array)).toEqual(before)
    const spots = new Set<string>()
    for (let i = 72; i < 216; i++) spots.add([0, 1, 2].map((c) => bare.position.getComponent(i, c).toFixed(4)).join())
    expect(spots.size).toBe(1)
    expect(bareSkull(bare)!.top).toBeGreaterThan(6)
    expect(bareSkull(man)).toBeUndefined()
  })
  it('makes each era once, and does nothing to a man of another make', () => {
    const own = { fresh: { whole: true, template: standIn() } } as unknown as OwnerAssets
    expect(oldMen(own, 'film')).toBe(oldMen(own, 'film'))
    expect(oldMen(own, 'videotape')).not.toBe(oldMen(own, 'film'))
    const plain = { fresh: { whole: false } } as unknown as OwnerAssets
    expect(oldMen(plain, 'film')).toBe(plain)
  })
  it('dresses the goalies in leather until the tape years, and never changes the kit it is given', () => {
    const was = { ...kit }
    expect(oldKit(kit, 'film').old?.goalie).toBeDefined()
    expect(oldKit(kit, 'earlyColour').gloves).toBe(kit.gloves)
    expect(oldKit(kit, 'videotape').old).toEqual({ visor: false })
    expect(kit).toEqual(was)
  })
})
