/**
 * A man's root, body and bones (RigRoot, RigBody, RigBone) work their matrices out only when they, or something above them, have
 * moved. The pose code asks for world matrices some 15,000 times a frame, mostly of bones that stand as they did a line earlier;
 * the numbers are the same to the last bit as three.js gives. Nothing may write their `matrix` or `matrixWorld` from outside
 * (nothing does).
 */
import * as THREE from 'three'

/**
 * A bone's angles, worked out when somebody reads them. three.js turns every write of a quaternion into angles at once (a matrix, an
 * arcsine, two arctangents), and the pose code writes thousands a frame and reads next to none. Same angles, from the same quaternion.
 */
class LateEuler extends THREE.Euler {
  /** The quaternion has been written since the angles were last worked out. */
  declare stale: boolean
  declare from: THREE.Quaternion
  declare private ex: number
  declare private ey: number
  declare private ez: number
  declare private eo: THREE.EulerOrder
  private know(): void { if (this.stale) { this.stale = false; this.setFromQuaternion(this.from, undefined, false) } }
  get _x(): number { this.know(); return this.ex }
  set _x(v: number) { this.know(); this.ex = v }
  get _y(): number { this.know(); return this.ey }
  set _y(v: number) { this.know(); this.ey = v }
  get _z(): number { this.know(); return this.ez }
  set _z(v: number) { this.know(); this.ez = v }
  // (a new order turns the angles he has into another turn: they have to be known first)
  get _order(): THREE.EulerOrder { return this.eo }
  set _order(o: THREE.EulerOrder) { if (o !== this.eo) this.know(); this.eo = o }
  // (all three written: what they were does not matter)
  override set(x: number, y: number, z: number, order?: THREE.EulerOrder): this { this.stale = false; super.set(x, y, z, order); return this }
}

/** What all three have, and how it is told that something moved. */
interface Placed extends THREE.Object3D {
  /** Counts up whenever the world matrix changes. */
  stamp: number
  place(): void
  arrive?(): void
}
type Make<T> = new (...a: any[]) => T // eslint-disable-line @typescript-eslint/no-explicit-any

/** Counts up whenever anything is hung on, or taken off, a man: the lists below are then made again. */
let shape = 0
let posing = false
/**
 * While men are being posed: what hangs on the bones without being one (stick, marks, bare hands) is left where it was. Nobody
 * looks at it before the picture is drawn, and the walk over the whole scene before that puts it right.
 */
export function whilePosing(pose: () => void): void { posing = true; try { pose() } finally { posing = false } }

const isPlaced = (o: THREE.Object3D | null): o is Placed => (o as { place?: unknown } | null)?.place !== undefined

function placed<B extends Make<THREE.Object3D>>(Base: B) {
  return class extends Base implements Placed {
    stamp = 0
    local = true
    /** Its turn has been written since `matrix` was made. */
    turned = true
    over: THREE.Object3D | null = null
    above: Placed | null = null
    aboveStamp = -1
    px = NaN; py = NaN; pz = NaN
    sx = NaN; sy = NaN; sz = NaN
    /** Itself and every placed thing below it, each after its parent; and what else hangs on those. */
    line: Placed[] = []
    rest: THREE.Object3D[] = []
    listed = -1

    constructor(...a: any[]) { // eslint-disable-line @typescript-eslint/no-explicit-any
      super(...a)
      const r = new LateEuler(), q = this.quaternion
      r.from = q
      Object.defineProperty(this, 'rotation', { configurable: true, enumerable: true, value: r })
      r._onChange(() => { q.setFromEuler(r, false); this.turned = true })
      q._onChange(() => { r.stale = true; this.turned = true })
    }

    override updateMatrix(): void {
      const p = this.position, s = this.scale
      if (!this.turned && p.x === this.px && p.y === this.py && p.z === this.pz && s.x === this.sx && s.y === this.sy && s.z === this.sz) return
      this.px = p.x; this.py = p.y; this.pz = p.z
      this.turned = false
      this.sx = s.x; this.sy = s.y; this.sz = s.z
      this.matrix.compose(p, this.quaternion, s)
      this.local = true
    }

    place(): void {
      if (this.matrixAutoUpdate) this.updateMatrix()
      const up = this.parent
      let moved = this.local
      if (up !== this.over) { this.over = up; this.above = isPlaced(up) ? up : null; moved = true }
      const above = this.above
      if (above !== null) {
        if (!moved && above.stamp === this.aboveStamp) return
        this.aboveStamp = above.stamp
      }
      this.local = false
      if (up === null) this.matrixWorld.copy(this.matrix)
      else {
        const a = up.matrixWorld.elements, b = this.matrix.elements, e = this.matrixWorld.elements
        for (let c = 0; c < 16; c += 4) {
          const x = b[c]!, y = b[c + 1]!, z = b[c + 2]!, w = b[c + 3]!
          for (let r = 0; r < 4; r++) {
            const v = a[r]! * x + a[r + 4]! * y + a[r + 8]! * z + a[r + 12]! * w
            if (v !== e[c + r]) { e[c + r] = v; moved = true }
          }
        }
      }
      if (moved) this.stamp++
    }

    list(): void {
      this.listed = shape
      this.line = []; this.rest = []
      const add = (o: Placed): void => { this.line.push(o); for (const c of o.children) if (isPlaced(c)) add(c); else this.rest.push(c) }
      add(this as unknown as Placed)
    }

    override updateMatrixWorld(): void {
      if (this.listed !== shape) this.list()
      const line = this.line
      for (let i = 0; i < line.length; i++) { const o = line[i]!; o.place(); if (o.arrive !== undefined) o.arrive() }
      if (posing) return
      for (const o of this.rest) o.updateMatrixWorld(true)
    }

    override updateWorldMatrix(up: boolean, down: boolean): void {
      // (a container that never moves has nothing to bring up to date)
      const p = this.parent
      if (up && p && (p.matrixAutoUpdate || p.matrixWorldAutoUpdate)) p.updateWorldMatrix(true, false)
      this.place()
      if (down) { const c = this.children; for (let i = 0; i < c.length; i++) c[i]!.updateWorldMatrix(false, true) }
    }

    override add(...o: THREE.Object3D[]): this { shape++; return super.add(...o) }
    override remove(...o: THREE.Object3D[]): this { shape++; return super.remove(...o) }
    override attach(o: THREE.Object3D): this { shape++; return super.attach(o) }
  }
}

export class RigBone extends placed(THREE.Bone) {}
export class RigRoot extends placed(THREE.Group) {}
export class RigBody extends placed(THREE.SkinnedMesh) {
  /** The world matrix that `bindMatrixInverse` undoes (three.js turns it round again on every walk). */
  private undone = -1
  arrive(): void {
    if (this.undone === this.stamp || this.bindMode !== THREE.AttachedBindMode) return
    this.undone = this.stamp
    this.bindMatrixInverse.copy(this.matrixWorld).invert()
  }
  override bind(skeleton: THREE.Skeleton, bindMatrix?: THREE.Matrix4): void { super.bind(skeleton, bindMatrix as THREE.Matrix4); this.undone = -1 }
}
