/**
 * A bone that works its matrices out only when it, or something above it, has moved. The pose code asks for world
 * matrices some 15,000 times a frame, mostly of bones that stand as they did a line earlier; the numbers are the same to
 * the last bit as three.js gives. Nothing may write a RigBone's `matrix` or `matrixWorld` from outside (nothing does).
 */
import * as THREE from 'three'

type Turn = { _x: number; _y: number; _z: number; _w: number }

export class RigBone extends THREE.Bone {
  /** Counts up whenever this bone's world matrix changes. */
  private stamp = 0
  private local = true
  private over: THREE.Object3D | null = null
  private overStamp = -1
  private px = NaN; private py = NaN; private pz = NaN
  private qx = NaN; private qy = NaN; private qz = NaN; private qw = NaN
  private sx = NaN; private sy = NaN; private sz = NaN

  override updateMatrix(): void {
    const p = this.position, q = this.quaternion as unknown as Turn, s = this.scale
    if (p.x === this.px && p.y === this.py && p.z === this.pz && q._x === this.qx && q._y === this.qy && q._z === this.qz && q._w === this.qw && s.x === this.sx && s.y === this.sy && s.z === this.sz) return
    this.px = p.x; this.py = p.y; this.pz = p.z
    this.qx = q._x; this.qy = q._y; this.qz = q._z; this.qw = q._w
    this.sx = s.x; this.sy = s.y; this.sz = s.z
    this.matrix.compose(p, this.quaternion, s)
    this.local = true
  }

  private place(): void {
    if (this.matrixAutoUpdate) this.updateMatrix()
    this.matrixWorldNeedsUpdate = false
    const up = this.parent
    if (up instanceof RigBone) {
      if (!this.local && up === this.over && up.stamp === this.overStamp) return
      this.overStamp = up.stamp
    }
    const a = up?.matrixWorld.elements, b = this.matrix.elements, e = this.matrixWorld.elements
    let moved = up !== this.over || this.local
    this.over = up
    this.local = false
    if (!a) this.matrixWorld.copy(this.matrix)
    else for (let c = 0; c < 16; c += 4) {
      const x = b[c]!, y = b[c + 1]!, z = b[c + 2]!, w = b[c + 3]!
      for (let r = 0; r < 4; r++) {
        const v = a[r]! * x + a[r + 4]! * y + a[r + 8]! * z + a[r + 12]! * w
        if (v !== e[c + r]) { e[c + r] = v; moved = true }
      }
    }
    if (moved) this.stamp++
  }

  override updateMatrixWorld(): void {
    this.place()
    const c = this.children
    for (let i = 0; i < c.length; i++) c[i]!.updateMatrixWorld(true)
  }

  override updateWorldMatrix(up: boolean, down: boolean): void {
    if (up && this.parent) this.parent.updateWorldMatrix(true, false)
    this.place()
    if (down) { const c = this.children; for (let i = 0; i < c.length; i++) c[i]!.updateWorldMatrix(false, true) }
  }
}
