/**
 * A bone that works its matrices out only when it, or something above it, has moved. The pose code asks for world
 * matrices some 15,000 times a frame, mostly of bones that stand as they did a line earlier; the numbers are the same to
 * the last bit as three.js gives. Nothing may write a RigBone's `matrix` or `matrixWorld` from outside (nothing does).
 * Its angles (`rotation`) are worked out only when somebody reads them, and its turn in the world once for every place it
 * has been in: three.js does the first at every write of the quaternion, and the second at every ask.
 */
import * as THREE from 'three'

type Turn = { _x: number; _y: number; _z: number; _w: number }

/** Angles that go after a quaternion, but only when asked. Hold on to the bone, not to its `rotation`, as ever. */
class LateEuler extends THREE.Euler {
  a = 0
  b = 0
  c = 0
  late = false
  constructor(private readonly of: THREE.Quaternion) { super() }
  now(): void { this.late = false; this.setFromQuaternion(this.of, undefined, false) }
  override clone(): this { return new THREE.Euler(this.x, this.y, this.z, this.order) as unknown as this }
  override set(x: number, y: number, z: number, order?: THREE.EulerOrder): this { this.late = false; super.set(x, y, z, order); return this }
}
// (three.js reads and writes the numbers of an Euler, its own or another one, as _x, _y and _z)
for (const [name, own] of [['_x', 'a'], ['_y', 'b'], ['_z', 'c']] as const) {
  Object.defineProperty(LateEuler.prototype, name, {
    get(this: LateEuler) { if (this.late) this.now(); return this[own] },
    set(this: LateEuler, v: number) { if (this.late) this.now(); this[own] = v },
  })
}

Object.defineProperty(LateEuler.prototype, 'order', {
  get(this: { _order: string }) { return this._order },
  // (three.js has the angles of a turn before its order changes)
  set(this: LateEuler & { _order: string; _onChangeCallback(): void }, v: string) { if (this.late) this.now(); this._order = v; this._onChangeCallback() },
})

const _p = new THREE.Vector3(), _s = new THREE.Vector3()

export class RigBone extends THREE.Bone {
  /** Counts up whenever this bone's world matrix changes. */
  stamp = 0
  private readonly inWorld = new THREE.Quaternion()
  private inWorldAt = -1
  private local = true
  private over: THREE.Object3D | null = null
  private overStamp = -1
  private px = NaN; private py = NaN; private pz = NaN
  private qx = NaN; private qy = NaN; private qz = NaN; private qw = NaN
  private sx = NaN; private sy = NaN; private sz = NaN

  constructor() {
    super()
    const q = this.quaternion, r = new LateEuler(q)
    r._onChange(() => { q.setFromEuler(r, false) })
    q._onChange(() => { r.late = true })
    Object.defineProperty(this, 'rotation', { configurable: true, enumerable: true, value: r })
  }

  override getWorldQuaternion(to: THREE.Quaternion): THREE.Quaternion {
    this.updateWorldMatrix(true, false)
    if (this.inWorldAt !== this.stamp) { this.matrixWorld.decompose(_p, this.inWorld, _s); this.inWorldAt = this.stamp }
    return to.copy(this.inWorld)
  }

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
