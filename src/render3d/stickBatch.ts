/**
 * Every shaft in the picture in a handful of draws. A stick's shaft is three pieces (body, knob tape, band) and there are up
 * to 44 men with one: with the bench in the picture that was 130 draws, more than the men themselves. Here all pieces of one
 * material go in one instanced draw. The pieces themselves stay where they are, posed and `visible` as before (the motion
 * blur and the posture checks read them), on a layer no camera draws.
 */
import * as THREE from 'three'
import type { StickMesh } from './stickMesh'

/** Nobody draws this layer. */
const PARKED = 31

interface Lot { pieces: THREE.Mesh[]; drawn: THREE.InstancedMesh }

export class StickBatch {
  readonly group = new THREE.Group()
  private readonly sets: Lot[] = []

  /** `sticks`: every man's, on the ice and on the bench. Call once their layers are settled (what is mirrored in the ice). */
  constructor(sticks: Iterable<StickMesh>) {
    this.group.name = 'sticks'
    const by = new Map<string, THREE.Mesh[]>()
    for (const s of sticks) for (const o of s.shaft.children) {
      if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) continue
      const key = [o.geometry.uuid, (o.material as THREE.Material).uuid, o.layers.mask, o.castShadow, o.receiveShadow].join()
      const l = by.get(key)
      if (l) l.push(o)
      else by.set(key, [o])
    }
    for (const pieces of by.values()) {
      const p = pieces[0]!, drawn = new THREE.InstancedMesh(p.geometry, p.material, pieces.length)
      drawn.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      drawn.castShadow = p.castShadow
      drawn.receiveShadow = p.receiveShadow
      drawn.layers.mask = p.layers.mask
      drawn.renderOrder = p.renderOrder
      drawn.frustumCulled = false
      drawn.name = 'stick-shafts'
      this.group.add(drawn)
      for (const o of pieces) o.layers.set(PARKED)
      this.sets.push({ pieces, drawn })
    }
  }

  /** Where they are now. The pieces' world matrices must be current. */
  sync(): void {
    for (const { pieces, drawn } of this.sets) {
      let n = 0
      for (const o of pieces) if (shown(o)) drawn.setMatrixAt(n++, o.matrixWorld)
      drawn.count = n
      drawn.visible = n > 0
      drawn.instanceMatrix.needsUpdate = true
    }
  }
}

function shown(o: THREE.Object3D): boolean {
  for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) return false
  return true
}
