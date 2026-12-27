/** The pucks of the warm-up: one mesh drawn many times. A carried one lies on the drawn blade; one that leaves or reaches a stick is eased from where it was drawn. */
import * as THREE from 'three'
import type { ShowPuck, } from './warmup'
import type { PuckNow } from './stage'

const MAX = 48

export class ShowPucks {
  readonly mesh: THREE.InstancedMesh
  private readonly was = new Map<ShowPuck, { x: number; z: number; ox: number; oz: number; by: string | null }>()
  private readonly m = new THREE.Matrix4()

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, private readonly half: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX)
    this.mesh.castShadow = true
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.name = 'pregame-pucks'
  }
  /** `blade`: where the man's drawn blade is, or null while it is off the ice. `dt` 0 = a cut. */
  update(list: ReadonlyArray<{ key: ShowPuck; now: PuckNow }>, blade: (id: string) => { x: number; z: number } | null, dt: number, eye: THREE.PerspectiveCamera, px: number): void {
    let n = 0
    if (dt === 0) this.was.clear()
    const ppf = px / 2 / Math.tan((eye.fov * Math.PI) / 360)
    for (const { key, now } of list) {
      if (n >= MAX) break
      const b = now.by ? blade(now.by) : null
      const tx = b ? b.x : now.x, tz = b ? b.z : now.z
      let w = this.was.get(key)
      if (!w) this.was.set(key, (w = { x: tx, z: tz, ox: 0, oz: 0, by: now.by }))
      else if (w.by !== now.by) { w.ox = w.x - tx; w.oz = w.z - tz; w.by = now.by }
      const k = Math.exp(-dt / 0.07)
      w.ox *= k; w.oz *= k
      w.x = tx + w.ox; w.z = tz + w.oz
      const far = Math.hypot(eye.position.x - w.x, eye.position.y, eye.position.z - w.z), s = Math.max(1, 2 / ((0.125 * ppf) / far))
      this.m.makeScale(s, Math.min(s, 2), s).setPosition(w.x, this.half * Math.min(s, 2) + now.y, w.z)
      this.mesh.setMatrixAt(n++, this.m)
    }
    this.mesh.count = n
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
